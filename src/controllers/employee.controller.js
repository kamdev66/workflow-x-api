const { Request, User, ApprovalFlow, AuditLog, ApprovalAction } = require("../modals/dbSchema");
const mongoose = require("mongoose");
const { transitionRequest } = require("../services/transition-request.service");
const { getApprovalFlow, getApproverUserId } = require("../utils/helper");
const defaultPagination = require("../config/config");
const { response } = require("../utils/apiResponse");

module.exports.insertNewRequest = async (req, res) => {
  const session = await Request.startSession();
  session.startTransaction();

  try {
    const { requestType, amount, reason } = req.body;

    // 1️⃣ Ensure logged in user exists
    const user = await User.findById(req.user.id);

    if (!user || !user.isActive || user.isBlocked) {
      return res.status(403).json({
        success: false,
        message: "Access denied or user is inactive/blocked"
      });
    }

    // 2️⃣ Only Employees can create requests
    if (user.role !== "EMPLOYEE") {
      return res.status(403).json({
        success: false,
        message: "Only employees can create requests"
      });
    }

    // 3️⃣ Validate request type
    const allowedTypes = ["LEAVE", "EXPENSE", "ACCESS"];
    if (!requestType || !allowedTypes.includes(requestType)) {
      return res.status(400).json({
        success: false,
        message: "Invalid or missing requestType"
      });
    }

    // 4️⃣ Expense validation rule
    if (requestType === "EXPENSE" && (!amount || amount <= 0)) {
      return res.status(400).json({
        success: false,
        message: "Amount is required for expense requests"
      });
    }

    // 5️⃣ Create Request → always in DRAFT
    const request = await Request.create(
      [
        {
          requestType,
          amount: requestType === "EXPENSE" ? amount : null,
          reason,
          createdBy: req.user.id,
          requestStatus: "DRAFT",
          currentApprover: null, // will be set after submission
        }
      ],
      { session }
    );

    // 6️⃣ Audit Log
    await AuditLog.create(
      [
        {
          entityType: "REQUEST",
          entityId: request[0]._id,
          action: "REQUEST_CREATED",
          performedBy: req.user.id,
          fromState: null,
          toState: "DRAFT"
        }
      ],
      { session }
    );

    await session.commitTransaction();
    session.endSession();

    const dataSet = response(201, "Request created successfully", {
      data: request[0]
    });

    return res.status(201).json(dataSet);

  } catch (error) {
    await session.abortTransaction();
    session.endSession();

    console.error("Create Request Error:", error);

    return res.status(422).json({
      success: false,
      message: "Error creating request",
      error: error.message
    });
  }
};


module.exports.updateDraftRequest = async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const requestId = req.params.requestId;
    const userId = req.user.id;

    const { requestType, amount, reason } = req.body;

    // 1️⃣ Find request
    const request = await Request.findById(requestId).session(session);

    if (!request) {
      return res.status(404).json({
        success: false,
        message: "Request not found"
      });
    }

    // 2️⃣ Only owner can update
    if (request.createdBy.toString() !== userId.toString()) {
      return res.status(403).json({
        success: false,
        message: "You are not allowed to update this request"
      });
    }

    // 3️⃣ Must be active
    if (!request.isActive) {
      return res.status(400).json({
        success: false,
        message: "Request is deleted and cannot be updated"
      });
    }

    // 4️⃣ Only DRAFT can be updated
    if (request.requestStatus !== "DRAFT") {
      return res.status(400).json({
        success: false,
        message: "Only DRAFT requests can be updated"
      });
    }

    // 5️⃣ Validation rules
    if (requestType) {
      const allowedTypes = ["LEAVE", "EXPENSE", "ACCESS"];
      if (!allowedTypes.includes(requestType)) {
        return res.status(400).json({
          success: false,
          message: "Invalid request type"
        });
      }
      request.requestType = requestType;
    }

    if (reason) request.reason = reason;

    if (requestType === "EXPENSE" || request.requestType === "EXPENSE") {
      if (!amount || amount <= 0) {
        return res.status(400).json({
          success: false,
          message: "Amount is required for expense requests"
        });
      }
      request.amount = amount;
    } else {
      request.amount = null;
    }

    request.modifiedDate = new Date();

    await request.save({ session });

    // 6️⃣ Audit Log
    await AuditLog.create(
      [
        {
          entityType: "REQUEST",
          entityId: requestId,
          action: "REQUEST_UPDATED",
          performedBy: userId
        }
      ],
      { session }
    );

    await session.commitTransaction();
    session.endSession();

    return res.status(200).json({
      success: true,
      message: "Draft request updated successfully",
      data: request
    });

  } catch (error) {
    await session.abortTransaction();
    session.endSession();

    console.error("Update Draft Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to update request",
      error: error.message
    });
  }
};


module.exports.submitRequest = async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const requestId = req.params.requestId;

    // 1️⃣ DRAFT → SUBMITTED
    const submittedReq = await transitionRequest({
      requestId,
      userId: req.user.id,
      nextState: "SUBMITTED",
      session
    });

    // 2️⃣ Dynamic Approval Flow
    const flow = await getApprovalFlow(submittedReq);

    if (!flow) {
      throw new Error("No approval flow configured");
    }

    // First approver from chain
    const firstStep = flow.approvers.sort((a, b) => a.order - b.order)[0];

    const approverId = await getApproverUserId(
      firstStep.role,
      submittedReq.createdBy
    );

    if (!approverId) {
      throw new Error("No approver found for role: " + firstStep.role);
    }

    // Assign approver
    submittedReq.currentApprover = approverId;
    await submittedReq.save({ session });

    // 3️⃣ SUBMITTED → PENDING_APPROVAL
    const pendingReq = await transitionRequest({
      requestId,
      userId: req.user.id,
      nextState: "PENDING_APPROVAL",
      session
    });

    await session.commitTransaction();
    session.endSession();

    res.json({
      success: true,
      message: "Request submitted successfully",
      data: pendingReq
    });

  } catch (err) {
    await session.abortTransaction();
    session.endSession();
    res.status(400).json({ success: false, message: err.message });
  }
};


module.exports.deleteDraftRequest = async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const requestId = req.params.requestId;
    const userId = req.user.id;

    // find request
    const request = await Request.findById(requestId).session(session);

    if (!request) {
      return res.status(404).json({
        success: false,
        message: "Request not found"
      });
    }

    // employee can delete only their own request
    if (request.createdBy.toString() !== userId.toString()) {
      return res.status(403).json({
        success: false,
        message: "You are not allowed to delete this request"
      });
    }

    // can delete only in DRAFT
    if (request.requestStatus !== "DRAFT") {
      return res.status(400).json({
        success: false,
        message: "Only DRAFT requests can be deleted"
      });
    }

    // SOFT DELETE
    request.isActive = false;
    request.deletedAt = new Date();
    await request.save({ session });

    // Audit Log
    await AuditLog.create(
      [
        {
          entityType: "REQUEST",
          entityId: requestId,
          action: "REQUEST_CANCELLED",
          performedBy: userId,
          fromState: "DRAFT",
          toState: "CANCELLED"
        }
      ],
      { session }
    );

    await session.commitTransaction();
    session.endSession();

    return res.status(200).json({
      success: true,
      message: "Draft request deleted successfully"
    });

  } catch (error) {
    await session.abortTransaction();
    session.endSession();

    console.error("Delete Draft Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to delete request",
      error: error.message
    });
  }
};

module.exports.getMyRequests = async (req, res) => {
  try {

    // 1️⃣ Pagination
    const currentPage = Math.max(
      parseInt(req.query.currentPage) || defaultPagination.currentPage,
      1
    );

    const limit = Math.min(
      parseInt(req.query.limit) || defaultPagination.itemsPerPage,
      50
    );

    const skip = (currentPage - 1) * limit;

    // 2️⃣ Base Filter → Only employee’s own
    const filter = {
      createdBy: new mongoose.Types.ObjectId(req.user.id),
      isActive: true
    };

    // 3️⃣ Filters
    const { requestType, requestStatus, search } = req.query;

    if (requestType) filter.requestType = requestType;
    if (requestStatus) filter.requestStatus = requestStatus;

    // 🔍 Search in reason
    if (search) {
      filter.reason = { $regex: search, $options: "i" };
    }

    // 4️⃣ Count after filters
    const totalDocuments = await Request.countDocuments(filter);
    const totalPage = Math.ceil(totalDocuments / limit);

    // 5️⃣ Aggregation Pipeline
    const pipeline = [
      { $match: filter },
      { $sort: { addedDate: -1 } },
      { $skip: skip },
      { $limit: limit },
      {
        $lookup: {
          from: "users",
          localField: "currentApprover",
          foreignField: "_id",
          as: "currentApproverDetails"
        }
      },
      {
        $unwind: {
          path: "$currentApproverDetails",
          preserveNullAndEmptyArrays: true
        }
      },
      {
        $project: {
          __v: 0,
          "currentApproverDetails.password": 0
        }
      }
    ];

    const data = await Request.aggregate(pipeline);
    const dataSet = response(200, "My request list", {
      list: data,
      pagination: {
        totalDocuments,
        totalPage,
        currentPage,
        limit
      }
    });

    return res.status(200).json(dataSet);

  } catch (error) {
    console.error("Get My Requests Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch requests",
      error: error.message
    });
  }
};


module.exports.getRequestById = async (req, res) => {
  try {
    const { requestId } = req.params;
    const userId = new mongoose.Types.ObjectId(req.user.id);

    // 1️⃣ Request + creator + current approver
    const requestAgg = await Request.aggregate([
      {
        $match: {
          _id: new mongoose.Types.ObjectId(requestId),
          isActive: true
        }
      },

      // createdBy user
      {
        $lookup: {
          from: "users",
          localField: "createdBy",
          foreignField: "_id",
          as: "createdBy"
        }
      },
      { $unwind: "$createdBy" },

      // current approver
      {
        $lookup: {
          from: "users",
          localField: "currentApprover",
          foreignField: "_id",
          as: "currentApprover"
        }
      },
      {
        $unwind: {
          path: "$currentApprover",
          preserveNullAndEmptyArrays: true
        }
      },

      // projection
      {
        $project: {
          requestType: 1,
          amount: 1,
          reason: 1,
          requestStatus: 1,
          isActive: 1,
          addedDate: 1,
          modifiedDate: 1,

          "createdBy._id": 1,
          "createdBy.name": 1,
          "createdBy.email": 1,
          "createdBy.role": 1,

          "currentApprover._id": 1,
          "currentApprover.name": 1,
          "currentApprover.email": 1,
          "currentApprover.role": 1
        }
      }
    ]);

    if (!requestAgg.length) {
      return res.status(404).json({
        success: false,
        message: "Request not found"
      });
    }

    const request = requestAgg[0];

    // 🔒 Ownership check
    if (request.createdBy._id.toString() !== userId.toString()) {
      return res.status(403).json({
        success: false,
        message: "You are not allowed to view this request"
      });
    }

    // 2️⃣ Approval history
    const approvals = await ApprovalAction.aggregate([
      {
        $match: {
          requestId: new mongoose.Types.ObjectId(requestId)
        }
      },
      {
        $lookup: {
          from: "users",
          localField: "approverId",
          foreignField: "_id",
          as: "approver"
        }
      },
      { $unwind: "$approver" },
      {
        $project: {
          status: 1,
          remarks: 1,
          order: 1,
          addedDate: 1,
          "approver._id": 1,
          "approver.name": 1,
          "approver.email": 1,
          "approver.role": 1
        }
      },
      { $sort: { addedDate: 1 } }
    ]);

    // 3️⃣ Audit logs
    const auditLogs = await AuditLog.aggregate([
      {
        $match: {
          entityId: new mongoose.Types.ObjectId(requestId),
          entityType: "REQUEST"
        }
      },
      {
        $lookup: {
          from: "users",
          localField: "performedBy",
          foreignField: "_id",
          as: "performedBy"
        }
      },
      { $unwind: "$performedBy" },
      {
        $project: {
          action: 1,
          fromState: 1,
          toState: 1,
          addedDate: 1,
          "performedBy._id": 1,
          "performedBy.name": 1,
          "performedBy.email": 1,
          "performedBy.role": 1
        }
      },
      { $sort: { addedDate: -1 } }
    ]);

    return res.status(200).json({
      success: true,
      message: "Request details",
      data: {
        request,
        approvals,
        auditLogs
      }
    });

  } catch (error) {
    console.error("Get Request Details Error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch request details",
      error: error.message
    });
  }
};
