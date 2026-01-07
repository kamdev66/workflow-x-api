const { default: mongoose } = require("mongoose");
const defaultPagination = require("../config/config");
const { User, Request, ApprovalAction } = require("../modals/dbSchema");
const { response } = require("../utils/apiResponse");
const { getNextApprover } = require("../utils/helper");
const { transitionRequest } = require("../services/transition-request.service");


module.exports.getEmployeeList = async (req, resp) => {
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
    console.log('req.user.id', req.user.id);
    // 2️⃣ Base filter (manager's team only)
    const filter = {
      role: "EMPLOYEE",
      managerId: new mongoose.Types.ObjectId(req.user.id),
      isActive: true
    };

    // 3️⃣ Filters
    const { isActive, isBlocked, search } = req.query;

    if (isActive !== undefined) filter.isActive = isActive == true;
    if (isBlocked !== undefined) filter.isBlocked = isBlocked == false;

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
    // console.log('fetchQuery', fetchQuery);
    const dataSet = response(200, "Employee List", {
      totalDocuments,
      totalPage,
      currentPage,
      limit: itemsPerPage,
      list: fetchQuery
    });

    return resp.status(200).json(dataSet);

  } catch (error) {
    console.error("Get Employee List Error:", error);

    const dataSet = response(
      422,
      "Error During Controller Execution",
      error.message
    );

    return resp.status(422).json(dataSet);
  }
};


module.exports.approveRequest = async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const requestId = req.params.requestId;
    const userId = req.user.id;

    const request = await Request.findById(requestId).session(session);
    if (!request) throw new Error("Request not found");

    if (request.currentApprover?.toString() !== userId) {
      throw new Error("You are not assigned approver");
    }

    // prevent duplicate approval
    const exists = await ApprovalAction.findOne({ requestId, approverId: userId });
    if (exists) throw new Error("Already acted");

    // log approval
    await ApprovalAction.create(
      [{ requestId, approverId: userId, status: "APPROVED" }],
      { session }
    );

    // find next approver
    const nextApprover = await getNextApprover(request);

    let nextState = "APPROVED";

    if (nextApprover) {
      nextState = "PENDING_APPROVAL";
      request.currentApprover = nextApprover;
      await request.save({ session });
    } else {
      request.currentApprover = null;
      await request.save({ session });
    }

    // move state
    await transitionRequest({
      requestId,
      userId,
      nextState,
      session
    });

    await session.commitTransaction();
    session.endSession();

    res.json({
      success: true,
      message:
        nextState === "APPROVED"
          ? "Fully Approved"
          : "Moved to next approver"
    });

  } catch (err) {
    await session.abortTransaction();
    session.endSession();
    res.status(400).json({ success: false, message: err.message });
  }
};


module.exports.rejectRequest = async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const requestId = req.params.requestId;
    const userId = req.user.id;

    // Lock the request inside transaction
    const request = await Request.findById(requestId)
      .session(session)
      .exec();

    if (!request) throw new Error("Request not found");

    // Must be in pending state
    if (request.requestStatus !== "PENDING_APPROVAL")
      throw new Error("Request is no longer pending approval");

    // Only assigned approver can act
    if (request.currentApprover?.toString() !== userId)
      throw new Error("You are not the assigned approver");

    // Prevent duplicate approval / rejection
    const alreadyActed = await ApprovalAction.findOne({
      requestId,
      approverId: userId
    }).session(session);

    if (alreadyActed)
      throw new Error("You have already taken action");

    // Record rejection
    await ApprovalAction.create([{
      requestId,
      approverId: userId,
      status: "REJECTED"
    }], { session });

    // Clear approver + mark rejected
    request.currentApprover = null;
    await request.save({ session });

    await transitionRequest({
      requestId,
      userId,
      nextState: "REJECTED",
      session
    });

    await session.commitTransaction();
    session.endSession();

    res.json({
      success: true,
      message: "Request rejected successfully"
    });

  } catch (err) {
    await session.abortTransaction();
    session.endSession();
    res.status(400).json({
      success: false,
      message: err.message
    });
  }
};

module.exports.listTeamRequests = async (req, res) => {
  try {
    const managerId = req.user.id;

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

    // 2️⃣ Base Filter → ⭐ ONLY requests assigned to this approver
    const filter = {
      isActive: true,
      currentApprover: new mongoose.Types.ObjectId(managerId)
    };

    // 3️⃣ Filters
    const { requestType, requestStatus, search } = req.query;

    // default → pending list
    filter.requestStatus = requestStatus || "PENDING_APPROVAL";

    if (requestType) filter.requestType = requestType;

    if (search) {
      filter.reason = { $regex: search, $options: "i" };
    }

    // 4️⃣ Count for pagination
    const totalDocuments = await Request.countDocuments(filter);
    const totalPage = Math.ceil(totalDocuments / limit);

    // 5️⃣ Fetch Team Requests
    const pipeline = [
      { $match: filter },
      { $sort: { addedDate: -1 } },
      { $skip: skip },
      { $limit: limit },

      // 🔍 Employee details
      {
        $lookup: {
          from: "users",
          localField: "createdBy",
          foreignField: "_id",
          as: "employee"
        }
      },
      {
        $unwind: {
          path: "$employee",
          preserveNullAndEmptyArrays: true
        }
      },

      // 🔍 Approver details
      {
        $lookup: {
          from: "users",
          localField: "currentApprover",
          foreignField: "_id",
          as: "approver"
        }
      },
      {
        $unwind: {
          path: "$approver",
          preserveNullAndEmptyArrays: true
        }
      },

      // 🔐 remove sensitive fields
      {
        $project: {
          __v: 0,
          "employee.password": 0,
          "approver.password": 0
        }
      }
    ];

    const data = await Request.aggregate(pipeline);
    const dataSet = response(200, "Requests assigned to you", {
      totalDocuments,
      totalPage,
      currentPage,
      limit: limit,
      list: data
    });

    return res.status(200).json(dataSet);

  } catch (error) {
    console.error("Manager Request List Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch team requests",
      error: error.message
    });
  }
};
