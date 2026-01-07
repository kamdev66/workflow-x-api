const jwt = require('jsonwebtoken');
const { User } = require('../modals/dbSchema')

const isAuthenticated = async (req, res, next) => {
    try {
        // console.log('req.cookies?.access_token',req.cookies?.access_token)
        // console.log('req.cookies?.access_token',req.cookies?.access_token)

        const token =
            req.cookies?.access_token ||
            req.headers.authorization
            // req.headers.authorization?.split(" ")[1];
        // console.log('tokkkkkk',token);
        if (!token) {
            return res.status(401).json({
                message: "Unauthorized! Token missing.",
            });
        }

        // verify token
        const decoded = jwt.verify(token, process.env.ACCESS_TOKEN_SECRET);

        if (!decoded || !decoded.id) {
            return res.status(401).json({
                message: "Unauthorized! Invalid token.",
            });
        }

        // find user from DB
        const user = await User.findById(decoded.id);
        console.log('userrrr',user);
        if (!user) {
            return res.status(401).json({ message: "Account not found." });
        }

        // Block / inactive checks
        if (user.isBlocked) {
            return res.status(403).json({ message: "User is blocked." });
        }

        if (user.isActive === false) {
            return res.status(403).json({ message: "User is deactivated." });
        }

        // attach to request
        req.user = user;
        req.role = user.role;

        return next();
    } catch (error) {
        console.log(error);
        return res.status(401).json({
            message: "Unauthorized! Token expired or invalid.",
        });
    }
};

module.exports = isAuthenticated;
