const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const { RefreshToken, User, AuditLog } = require("../modals/dbSchema");
const { AuthError } = require("../error-handler");
const { validateLogin } = require("../validations/validation");
const { response } = require("../utils/apiResponse");


module.exports.login = async (req, resp, next) => {
    try {
        await validateLogin.validateAsync(req.body);

        const { email, password } = req.body;

        const user = await User.findOne({ email, isActive: true });

        if (!user) throw new AuthError("Invalid email or password");
        if (user.isBlocked) throw new AuthError("User is blocked");

        const isValid = await bcrypt.compare(password, user.password);
        if (!isValid) throw new AuthError("Invalid email or password");

        /** 🔐 JWT Payload */
        const payload = {
            id: user._id,
            role: user.role
        };

        /** 🔑 Tokens */
        const accessToken = jwt.sign(
            payload,
            process.env.ACCESS_TOKEN_SECRET,
            { expiresIn: "15m" }
        );

        const refreshToken = jwt.sign(
            payload,
            process.env.REFRESH_TOKEN_SECRET,
            { expiresIn: "7d" }
        );

        /** ♻ Refresh Token Storage */
        await RefreshToken.create({
            userId: user._id,
            token: refreshToken,
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
        });

        /** 🍪 Secure Cookies */
        resp.cookie("access_token", accessToken, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "strict"
        });

        resp.cookie("refresh_token", refreshToken, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "strict"
        });

        /** 📝 Audit Log (ROLE BASED) */
        const LOGIN_ACTION_BY_ROLE = {
            EMPLOYEE: "EMPLOYEE_LOGIN",
            MANAGER: "MANAGER_LOGIN",
            ADMIN: "ADMIN_LOGIN",
            FINANCE: "FINANCE_LOGIN"
        };

        await AuditLog.create({
            entityType: "USER",
            entityId: user._id,
            action: LOGIN_ACTION_BY_ROLE[user.role] || "USER_LOGIN",
            performedBy: user._id
        });

        return resp.status(200).json({
            success: true,
            message: "Login successful",
            data: {
                id: user._id,
                name: user.name,
                email: user.email,
                role: user.role
            }
        });

    } catch (error) {
        next(error);
    }
};


module.exports.refreshToken = async (req, resp, next) => {
    try {
        const token =
            req.cookies?.refresh_token ||
            req.headers.authorization?.split(" ")[1];

        if (!token) throw new AuthError("Refresh token missing");

        const decoded = jwt.verify(token, process.env.REFRESH_TOKEN_SECRET);

        const storedToken = await RefreshToken.findOne({ token });

        if (!storedToken || storedToken.isRevoked) {
            // 🚨 Token reuse attack
            await RefreshToken.updateMany(
                { userId: decoded.id },
                { isRevoked: true }
            );
            throw new AuthError("Session compromised. Please login again.");
        }

        if (storedToken.expiresAt < new Date()) {
            storedToken.isRevoked = true;
            await storedToken.save();
            throw new AuthError("Refresh token expired");
        }

        const user = await User.findById(decoded.id);
        if (!user || !user.isActive) throw new AuthError("User not found");
        if (user.isBlocked) throw new AuthError("User is blocked");

        // 🔒 Single session for Admin & Finance
        if (["ADMIN", "FINANCE"].includes(user.role)) {
            await RefreshToken.updateMany(
                { userId: user._id },
                { isRevoked: true }
            );
        } else {
            storedToken.isRevoked = true;
            await storedToken.save();
        }

        const payload = { id: user._id, role: user.role };

        const newAccessToken = jwt.sign(
            payload,
            process.env.ACCESS_TOKEN_SECRET,
            { expiresIn: "15m" }
        );

        const newRefreshToken = jwt.sign(
            payload,
            process.env.REFRESH_TOKEN_SECRET,
            { expiresIn: "7d" }
        );

        await RefreshToken.create({
            userId: user._id,
            token: newRefreshToken,
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
        });

        resp.cookie("access_token", newAccessToken, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "strict"
        });

        resp.cookie("refresh_token", newRefreshToken, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "strict"
        });

        await AuditLog.create({
            entityType: "USER",
            entityId: user._id,
            action: "REFRESH_TOKEN_ROTATED",
            performedBy: user._id
        });

        resp.status(200).json({
            success: true,
            message: "Token refreshed successfully"
        });

    } catch (error) {
        next(error);
    }
};


module.exports.logout = async (req, resp) => {
    resp.clearCookie("access_token");
    resp.clearCookie("refresh_token");

    return resp.status(200).json({
        success: true,
        message: "Logged out successfully"
    });
};


module.exports.fetchProfile = async (req, resp) => {
    try {
        const userId = req.user.id; // from JWT

        const user = await User.findOne({
            _id: userId,
            isActive: true
        })
            .select("name email role managerId")
            .lean();

        if (!user) {

            dataSet = response(404, "User not found");
            resp.status(404).json(dataSet);
        }

        if (user.isBlocked) {
            dataSet = response(403, "User is Blocked");
            resp.status(403).json(dataSet);
        }

        // Optional audit
        await AuditLog.create({
            entityType: user.role,
            entityId: user._id,
            action: "PROFILE_VIEWED",
            performedBy: user._id
        });

        dataSet = response(200, "Profile fetched successfully", user);
        return resp.status(200).json(dataSet);

    } catch (e) {
        dataSet = response(422, "Error In Controller", e.message);
        resp.status(422).json(dataSet);
    }
};

