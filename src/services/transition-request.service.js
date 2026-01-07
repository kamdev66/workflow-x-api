const mongoose = require("mongoose");
const { Request, AuditLog } = require("../modals/dbSchema");

const validTransitions = {
  DRAFT: ["SUBMITTED", "CANCELLED"],
  SUBMITTED: ["PENDING_APPROVAL", "CANCELLED"],
  PENDING_APPROVAL: ["APPROVED", "REJECTED"],
  APPROVED: [],
  REJECTED: [],
  CANCELLED: []
};

exports.transitionRequest = async ({ requestId, userId, nextState, session }) => {
console.log('requestId222',requestId)
  const request = await Request.findById(requestId).session(session);
  if (!request) throw new Error("Request not found");

  const currentState = request.requestStatus;

  if (!validTransitions[currentState]?.includes(nextState)) {
    throw new Error(`Invalid Transition: ${currentState} → ${nextState}`);
  }

  // ownership rule
  if (["DRAFT", "SUBMITTED"].includes(currentState)) {
    if (request.createdBy.toString() !== userId.toString()) {
      throw new Error("You are not allowed to change this request");
    }
  }

  // update state
  request.requestStatus = nextState;
  request.modifiedDate = new Date();
  await request.save({ session });

  // audit log
  await AuditLog.create(
    [
      {
        entityType: "REQUEST",
        entityId: requestId,
        action: "STATE_CHANGED",
        fromState: currentState,
        toState: nextState,
        performedBy: userId
      }
    ],
    { session }
  );

  return request;
};
