const { ApprovalFlow, User, ApprovalAction } = require("../modals/dbSchema");

// ---------------- FLOW PICKER ----------------
const getApprovalFlow = async (request) => {
  const query = {
    requestType: request.requestType,
    isActive: true
  };

  if (request.amount != null) {
    query.$and = [
      { $or: [{ minAmount: null }, { minAmount: { $lte: request.amount } }] },
      { $or: [{ maxAmount: null }, { maxAmount: { $gte: request.amount } }] }
    ];
  }

  return ApprovalFlow.findOne(query);
};

// ---------------- USER FINDER ----------------
const getApproverUserId = async (role, employeeId) => {
  if (role === "MANAGER") {
    const employee = await User.findById(employeeId);
    return employee?.managerId || null;
  }

  const user = await User.findOne({ role, isActive: true });
  return user?._id || null;
};

// ---------------- NEXT APPROVER ENGINE ----------------
const getNextApprover = async (request) => {
  const flow = await getApprovalFlow(request);
  if (!flow) return null;

  const sorted = [...flow.approvers].sort((a, b) => a.order - b.order);

  const lastApproval = await ApprovalAction
    .findOne({ requestId: request._id })
    .sort({ order: -1 });

  const currentOrder = lastApproval?.order || 1;

  const nextStep = sorted.find(step => step.order === currentOrder + 1);
  if (!nextStep) return null;

  return getApproverUserId(nextStep.role, request.createdBy);
};

module.exports = {
  getApprovalFlow,
  getApproverUserId,
  getNextApprover
};
