const jwt = require("jsonwebtoken");
const { response } = require("../utils/apiResponse");
const { validateOneTimeRegistration, validateAdminLogin, validateNewUser } = require("../validations/validation");
const { User, RefreshToken, AuditLog, ApprovalFlow } = require("../modals/dbSchema");
let dataSet = {};
const bcrypt = require('bcryptjs');
const { ValidationError, AuthError } = require("../error-handler");
const httpContext = require("express-http-context");
const defaultPagination = require("../config/config");

module.exports.oneTimeRegistered = async (req, resp) => {
    try {
        // Validate request
        await validateOneTimeRegistration.validateAsync(req.body);

        const { name, email, password } = req.body;

        // Check duplicate email
        const already = await User.findOne({
            email: email,
            isActive: true,
        });

        if (already) {
            return resp.status(409).json({
                message: "Email already exists",
            });
        }

        // Hash password
        const hashedPassword = await bcrypt.hash(password, 10);

        // Save user
        const insertedObject = new User({
            name,
            email,
            password: hashedPassword,
            role: "ADMIN",
        });

        await insertedObject.save();

        return resp.status(201).json({
            message: "Registered Success",
        });

    } catch (e) {
        dataSet = response(422, "Error In Controller", e.message);
        return resp.status(422).json(dataSet);
    }
};


module.exports.adminLogin = async (req, resp, next) => {
    try {
        // 1️⃣ Validate request body
        await validateAdminLogin.validateAsync(req.body);

        const { email, password } = req.body;

        // 2️⃣ Find admin user
        const user = await User.findOne({
            email,
            isActive: true
        });

        if (!user) {
            throw new AuthError("Invalid email or password");
        }


        // 4️⃣ Blocked user check (IMMEDIATE DENIAL)
        if (user.isBlocked) {
            throw new AuthError("User is blocked");
        }

        // 5️⃣ Validate password
        const isPasswordValid = await bcrypt.compare(password, user.password);

        if (!isPasswordValid) {
            throw new AuthError("Invalid email or password");
        }

        // 6️⃣ Generate short-lived access token
        const accessToken = jwt.sign(
            { id: user._id, role: "ADMIN" },
            process.env.ACCESS_TOKEN_SECRET,
            { expiresIn: "15m" }
        );

        // 7️⃣ Generate refresh token
        const refreshToken = jwt.sign(
            { id: user._id, role: "ADMIN" },
            process.env.REFRESH_TOKEN_SECRET,
            { expiresIn: "7d" }
        );
        console.log('user', user);
        // 8️⃣ Store refresh token in DB (ROTATION SUPPORT)
        await RefreshToken.create({
            userId: user._id,
            token: refreshToken,
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
        });

        // 9️⃣ Set cookies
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

        // 🔟 Audit log (SECURITY EVENT)
        await AuditLog.create({
            entityType: "USER",
            entityId: user._id,
            action: "ADMIN_LOGIN",
            performedBy: user._id,
            metadata: {
                ip: req.ip,
                userAgent: req.headers["user-agent"]
            }
        });

        // 1️⃣1️⃣ Response
        return resp.status(200).json({
            status: "success",
            message: "Admin login successful",
            user: {
                id: user._id,
                email: user.email,
                name: user.name,
                role: user.role
            }
        });

    } catch (error) {
        return next(error); // ✅ Centralized error handler
    }
};


module.exports.refreshToken = async (req, resp, next) => {
    try {
        const token =
            req.cookies?.refresh_token ||
            req.headers.authorization?.split(" ")[1];

        if (!token) {
            throw new ValidationError("Refresh token missing");
        }

        const decoded = jwt.verify(
            token,
            process.env.REFRESH_TOKEN_SECRET
        );

        const storedToken = await RefreshToken.findOne({
            token,
            isRevoked: false
        });

        if (!storedToken) {
            throw new AuthError("Refresh token revoked or invalid");
        }

        const user = await User.findById(decoded.id);

        if (!user || !user.isActive) {
            throw new AuthError("User not found");
        }

        if (user.isBlocked) {
            throw new AuthError("User is blocked");
        }

        storedToken.isRevoked = true;
        await storedToken.save();

        const newRefreshToken = jwt.sign(
            { id: user._id, role: user.role },
            process.env.REFRESH_TOKEN_SECRET,
            { expiresIn: "7d" }
        );

        await RefreshToken.create({
            userId: user._id,
            token: newRefreshToken,
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
        });

        const accessToken = jwt.sign(
            { id: user._id, role: user.role },
            process.env.ACCESS_TOKEN_SECRET,
            { expiresIn: "15m" }
        );

        resp.cookie("access_token", accessToken, {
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
            performedBy: user._id,
            metadata: {
                ip: req.ip,
                userAgent: req.headers["user-agent"]
            }
        });

        return resp.status(200).json({
            status: "success",
            message: "Token refreshed successfully"
        });

    } catch (error) {
        return next(error);
    }
};

//logot admin
module.exports.logoutAdmin = async (req, resp, next) => {
    resp.clearCookie("access_token");
    resp.clearCookie("refresh_token");

    resp.status(201).json({
        success: true,
    });
};

module.exports.insertNewUser = async (req, res) => {
    try {
        // 1️⃣ Validate incoming data
        const validatedNewUser = await validateNewUser.validateAsync(req.body);

        const { name, email, password, role, managerId } = validatedNewUser;

        // 2️⃣ Check if user already exists (active)
        const existingUser = await User.findOne({
            email,
            isActive: true,
            isDeleted: false
        });

        if (existingUser) {
            return res.status(409).json(
                response(409, "User with this email already exists")
            );
        }

        // 3️⃣ Hash password
        const hashedPassword = await bcrypt.hash(password, 10);

        // 4️⃣ Get logged-in admin details
        // const loginDetails = httpContext.get("loginDetails");

        // 5️⃣ Create new user
        const newUser = new User({
            name,
            email,
            password: hashedPassword,
            role,
            managerId: role === "EMPLOYEE" ? managerId : null,
            createdBy: req.user._id
            //   createdBy: loginDetails?.loginId || req.user._id
        });

        const savedUser = await newUser.save();

        // 6️⃣ Remove sensitive fields from response
        const userResponse = savedUser.toObject();
        delete userResponse.password;

        
        return res.status(201).json(
            response(201, "User created successfully", {
                user: userResponse
            })
        );

    } catch (error) {
        console.error("Insert User Error:", error);

        return res.status(422).json(
            response(422, "Error creating user", error.message)
        );
    }
};


module.exports.getUserList = async (req, resp) => {
  try {
    // 1️⃣ Pagination defaults
    const currentPage = Math.max(
      parseInt(req.query.currentPage) || defaultPagination.currentPage,
      1
    );

    const itemsPerPage = Math.min(
      parseInt(req.query.limit) || defaultPagination.itemsPerPage,
      50
    );

    const skip = (currentPage - 1) * itemsPerPage;

    // 2️⃣ Base filter (soft delete safe)
    const filter = {
      isActive: true
    };

    // 3️⃣ Filters
    const { role, isActive, isBlocked, search } = req.query;

    if (role) filter.role = role;
    if (isActive !== undefined) filter.isActive = isActive === true;
    if (isBlocked !== undefined) filter.isBlocked = isBlocked === true;

    // 4️⃣ Search (name / email)
    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: "i" } },
        { email: { $regex: search, $options: "i" } }
      ];
    }

    // 5️⃣ Total count AFTER filters
    const totalDocuments = await User.countDocuments(filter);
    const totalPage = Math.ceil(totalDocuments / itemsPerPage);

    // 6️⃣ Aggregation pipeline
    const aggregationPipeline = [
      { $match: filter },
      { $sort: { _id: -1 } },
      { $skip: skip },
      { $limit: itemsPerPage },
      {
        $project: {
          password: 0 // 🔐 hide password
        }
      }
    ];

    const fetchQuery = await User.aggregate(aggregationPipeline);

    const dataSet = response(200, "User List", {
      list: fetchQuery,
      pagination: {
        totalDocuments,
        totalPage,
        currentPage,
        limit: itemsPerPage
      }
    });

    return resp.status(200).json(dataSet);


  } catch (error) {
    console.error("Get User List Error:", error);

    const dataSet = response(
      422,
      "Error During Controller Execution",
      error.message
    );

    return resp.status(422).json(dataSet);
  }
};


module.exports.updateUserById = async (req, resp) => {
  try {
    const { userId } = req.params;

    // Fields allowed to update
    const allowedUpdates = [
      "name",
      "email",
      "role",
      "managerId"
    ];

    const updateData = {};
    for (const key of allowedUpdates) {
      if (req.body[key] !== undefined) {
        updateData[key] = req.body[key];
      }
    }

    if (Object.keys(updateData).length === 0) {
      return resp.status(400).json(
        response(400, "No valid fields provided to update")
      );
    }

    const updatedUser = await User.findOneAndUpdate(
      { _id: userId, isActive: true },
      { $set: updateData },
      { new: true }
    ).select("-password");

    if (!updatedUser) {
      return resp.status(404).json(
        response(404, "User not found")
      );
    }

    const dataSet = response(200, "User updated successfully", updatedUser);

    return resp.status(200).json(dataSet);

  } catch (error) {
    console.error("Update User Error:", error);

    return resp.status(422).json(
      response(422, "Error updating user", error.message)
    );
  }
};


module.exports.blockUnblockUser = async (req, resp) => {
  try {
    const { userId } = req.params;
    const { isBlocked } = req.body;

    const updatedUser = await User.findOneAndUpdate(
      { _id: userId },
      { $set: { isBlocked } },
      { new: true }
    ).select("-password");

    if (!updatedUser) {
      return resp.status(404).json(
        response(404, "User not found")
      );
    }

    const message = isBlocked
      ? "User blocked successfully"
      : "User unblocked successfully";

    const dataSet = response(200, message, updatedUser);

    return resp.status(200).json(dataSet);

  } catch (error) {
    console.error("Block User Error:", error);

    return resp.status(422).json(
      response(422, "Error blocking user", error.message)
    );
  }
};

module.exports.deleteUser = async (req, resp) => {
  try {
    const { userId } = req.params;

    const deletedUser = await User.findOneAndUpdate(
      { _id: userId, isActive: true },
      {
        $set: {
          isActive: false,
          deletedAt: new Date()
        }
      },
      { new: true }
    ).select("-password");

    if (!deletedUser) {
      return resp.status(404).json(
        response(404, "User not found or already deleted")
      );
    }

    const dataSet = response(200, "User deleted successfully", {
      userId: deletedUser._id
    });

    return resp.status(200).json(dataSet);

  } catch (error) {
    console.error("Delete User Error:", error);

    return resp.status(422).json(
      response(422, "Error deleting user", error.message)
    );
  }
};


module.exports.insertNewApprovalFlow = async (req, res) => {
  try {
    const { requestType, minAmount, maxAmount, approvers } = req.body;

    if (!requestType || !approvers || !approvers.length) {
      return res.status(400).json(
        response(400, "Invalid approval flow data")
      );
    }

    // Ensure approvers are sorted by order
    approvers.sort((a, b) => a.order - b.order);

    const newFlow = new ApprovalFlow({
      requestType,
      minAmount: minAmount ?? null,
      maxAmount: maxAmount ?? null,
      approvers,
      createdBy: req.user._id
    });

    const savedFlow = await newFlow.save();

    return res.status(201).json(
      response(201, "Approval flow created successfully", {
        flow: savedFlow
      })
    );

  } catch (error) {
    console.error("Create Approval Flow Error:", error);

    return res.status(422).json(
      response(422, "Error creating approval flow", error.message)
    );
  }
};

module.exports.getApprovalFlowList = async (req, res) => {
  try {
    // 1️⃣ Pagination defaults
    const currentPage = Math.max(
      parseInt(req.query.currentPage) || defaultPagination.currentPage,
      1
    );

    const itemsPerPage = Math.min(
      parseInt(req.query.limit) || defaultPagination.itemsPerPage,
      50
    );

    const skip = (currentPage - 1) * itemsPerPage;

    // 2️⃣ Base filter
    const filter = {
      isActive: true
    };

    // 3️⃣ Filters
    const { requestType, search } = req.query;

    if (requestType) {
      filter.requestType = requestType;
    }

    // 4️⃣ Search (by approver role or requestType)
    if (search) {
      filter.$or = [
        { requestType: { $regex: search, $options: "i" } },
        { "approvers.role": { $regex: search, $options: "i" } }
      ];
    }

    // 5️⃣ Total count AFTER filters
    const totalDocuments = await ApprovalFlow.countDocuments(filter);
    const totalPage = Math.ceil(totalDocuments / itemsPerPage);

    // 6️⃣ Aggregation pipeline
    const aggregationPipeline = [
      { $match: filter },
      { $sort: { _id: -1 } },
      { $skip: skip },
      { $limit: itemsPerPage },
      {
        $project: {
          __v: 0
        }
      }
    ];

    const fetchQuery = await ApprovalFlow.aggregate(aggregationPipeline);

    const dataSet = response(200, "Approval Flow List", {
      totalDocuments,
      totalPage,
      currentPage,
      limit: itemsPerPage,
      data: fetchQuery
    });

    return res.status(200).json(dataSet);

  } catch (error) {
    console.error("Get Approval Flow List Error:", error);

    const dataSet = response(
      422,
      "Error During Controller Execution",
      error.message
    );

    return res.status(422).json(dataSet);
  }
};

module.exports.updateApprovalFlowID = async (req, res) => {
  try {
    const { flowId } = req.params;
    const { minAmount, maxAmount, approvers, isActive } = req.body;

    const updateData = {
      modifiedDate: new Date()
    };

    if (minAmount !== undefined) updateData.minAmount = minAmount;
    if (maxAmount !== undefined) updateData.maxAmount = maxAmount;

    if (approvers) {
      approvers.sort((a, b) => a.order - b.order);
      updateData.approvers = approvers;
    }

    if (typeof isActive === "boolean") {
      updateData.isActive = isActive;
    }

    const updatedFlow = await ApprovalFlow.findByIdAndUpdate(
      flowId,
      { $set: updateData },
      { new: true }
    );

    if (!updatedFlow) {
      return res.status(404).json(
        response(404, "Approval flow not found")
      );
    }

    return res.status(200).json(
      response(200, "Approval flow updated successfully", {
        flow: updatedFlow
      })
    );

  } catch (error) {
    console.error("Update Approval Flow Error:", error);

    return res.status(422).json(
      response(422, "Error updating approval flow", error.message)
    );
  }
};

module.exports.getAllAuditLogs = async (req, res) => {
  try {
    // 1️⃣ Pagination defaults
    const currentPage = Math.max(
      parseInt(req.query.currentPage) || defaultPagination.currentPage,
      1
    );

    const itemsPerPage = Math.min(
      parseInt(req.query.limit) || defaultPagination.itemsPerPage,
      50
    );

    const skip = (currentPage - 1) * itemsPerPage;

    // 2️⃣ Base filter
    const filter = {};

    // 3️⃣ Filters
    const {
      entityType,
      entityId,
      action,
      performedBy,
      fromState,
      toState,
      fromDate,
      toDate,
      search
    } = req.query;

    if (entityType) filter.entityType = entityType;
    if (entityId) filter.entityId = entityId;
    if (action) filter.action = action;
    if (performedBy) filter.performedBy = performedBy;
    if (fromState) filter.fromState = fromState;
    if (toState) filter.toState = toState;

    // 4️⃣ Date range filter
    if (fromDate || toDate) {
      filter.addedDate = {};
      if (fromDate) filter.addedDate.$gte = new Date(fromDate);
      if (toDate) filter.addedDate.$lte = new Date(toDate);
    }

    // 5️⃣ Search (action / entityType / state)
    if (search) {
      filter.$or = [
        { action: { $regex: search, $options: "i" } },
        { entityType: { $regex: search, $options: "i" } },
        { fromState: { $regex: search, $options: "i" } },
        { toState: { $regex: search, $options: "i" } }
      ];
    }

    // 6️⃣ Total count AFTER filters
    const totalDocuments = await AuditLog.countDocuments(filter);
    const totalPage = Math.ceil(totalDocuments / itemsPerPage);

    // 7️⃣ Aggregation pipeline
    const aggregationPipeline = [
      { $match: filter },
      { $sort: { addedDate: -1 } },
      { $skip: skip },
      { $limit: itemsPerPage },
      {
        $lookup: {
          from: "users",
          localField: "performedBy",
          foreignField: "_id",
          as: "performedByUser"
        }
      },
      {
        $unwind: {
          path: "$performedByUser",
          preserveNullAndEmptyArrays: true
        }
      },
      {
        $project: {
          __v: 0,
          "performedByUser.password": 0
        }
      }
    ];

    const logs = await AuditLog.aggregate(aggregationPipeline);

    const dataSet = response(200, "Audit Logs List", {
      totalDocuments,
      totalPage,
      currentPage,
      limit: itemsPerPage,
      data: logs
    });

    return res.status(200).json(dataSet);

  } catch (error) {
    console.error("Get Audit Logs Error:", error);

    return res.status(422).json(
      response(
        422,
        "Error fetching audit logs",
        error.message
      )
    );
  }
};



