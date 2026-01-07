const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const UserSchema = new Schema({
  name: {
    type: String,
    required: true,
    trim: true
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true
  },
  password: {
    type: String,
    required: true,
    minlength: 6
  },
  managerId: {
    type: mongoose.Types.ObjectId,
    ref: "User",
    default: null,
  },
  role: {
    type: String,
    enum: ["ADMIN", "MANAGER", "EMPLOYEE"],
    default: "EMPLOYEE"
  },
  isActive: { type: Boolean, required: true, default: true },
  isBlocked: { type: Boolean, default: false },
  addedDate: { type: Date, required: true, default: () => new Date() },
  modifiedDate: { type: Date, required: true, default: () => new Date() },
  deletedAt: { type: Date, required: true, default: () => new Date() },
  createdBy: {
    type: mongoose.Types.ObjectId,
    ref: "User",
    // default: null,
  },
});
// UserSchema.index({ email: 1 }, { unique: true });
// UserSchema.index({ managerId: 1 });
// UserSchema.index({ role: 1 });
// UserSchema.index({ isActive: 1 });
// UserSchema.index({ isBlocked: 1 });
const User = mongoose.model("user", UserSchema);


const RequestSchema = new Schema({
  requestType: {
    type: String,
    enum: ["LEAVE", "EXPENSE", "ACCESS"],
    required: true
  },
  startDate: Date, //for leave only
  endData: Date,//for leave only
  amount: Number,
  reason: String,
  createdBy: {
    type: mongoose.Types.ObjectId,
    ref: "User"
  },
  requestStatus: {
    type: String,
    enum: [
      "DRAFT", "SUBMITTED", "PENDING_APPROVAL", "APPROVED", "REJECTED",
      "CANCELLED"
    ],
    default: "DRAFT"

  },
  currentApprover: {
    type: mongoose.Types.ObjectId,
    ref: "User"
  },
  isActive: { type: Boolean, default: true },
  addedDate: { type: Date, required: true, default: () => new Date() },
  modifiedDate: { type: Date, required: true, default: () => new Date() },

});
// RequestSchema.index({ createdBy: 1 });
// RequestSchema.index({ currentApprover: 1 });
// RequestSchema.index({ requestStatus: 1 });
// RequestSchema.index({ isActive: 1 });
// RequestSchema.index({ createdBy: 1, requestStatus: 1 });
const Request = mongoose.model("request", RequestSchema);

const ApprovalFlowSchema = new Schema(
  {
    requestType: {
      type: String,
      enum: ["LEAVE", "EXPENSE", "ACCESS"],
      required: true
    },

    // ✅ Rule conditions (configurable, not hardcoded)
    minAmount: {
      type: Number,
      default: null
    },

    maxAmount: {
      type: Number,
      default: null
    },

    // ✅ Ordered approval chain
    approvers: [
      {
        role: {
          type: String,
          enum: ["MANAGER", "FINANCE", "ADMIN"],
          required: true
        },
        order: {
          type: Number,
          required: true
        }
      }
    ],

    // ✅ Enable / disable flow
    isActive: {
      type: Boolean,
      default: true
    },

    // ✅ Audit fields
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "User"
    },

    addedDate: {
      type: Date,
      default: Date.now
    },

    modifiedDate: {
      type: Date,
      default: Date.now
    }
  },
  { timestamps: true }
);
ApprovalFlowSchema.index({ requestType: 1, minAmount: 1, maxAmount: 1 });

const ApprovalFlow = mongoose.model("approval_flow", ApprovalFlowSchema);


const ApprovalActionSchema = new Schema({
  requestId: {
    type: mongoose.Types.ObjectId,
    ref: "Request"
  },
  approverId: {
    type: mongoose.Types.ObjectId,
    ref: "User"
  },
  status: {
    type: String,
    enum: ["APPROVED", "REJECTED"]
  },
  remarks: String,
  order: Number,
  addedDate: { type: Date, required: true, default: () => new Date() },
  modifiedDate: { type: Date, required: true, default: () => new Date() },

});
// ApprovalActionSchema.index({ requestId: 1 });
// ApprovalActionSchema.index({ approverId: 1 });

// // Prevent duplicate approval attempt
// ApprovalActionSchema.index(
//   { requestId: 1, approverId: 1 },
//   { unique: true }
// );
const ApprovalAction = mongoose.model("approval_action", ApprovalActionSchema);


const AuditLogSchema = new Schema({
  entityType: { type: String }, //user,request
  entityId: { type: mongoose.Types.ObjectId, },
  action: {
    type: String,
    required: true,
    enum: [
      "EMPLOYEE_LOGIN",
      "MANAGER_LOGIN",
      "ADMIN_LOGIN",
      "FINANCE_LOGIN",
      "REFRESH_TOKEN_ROTATED",
      "PROFILE_VIEWED",
      "REQUEST_CREATED",
      "REQUEST_UPDATED",
      "STATE_CHANGED",
      "REQUEST_APPROVED",
      "REQUEST_REJECTED",
      "REQUEST_CANCELLED",
      "USER_CREATED",
      "USER_UPDATED",
      "USER_BLOCKED",
      "USER_UNBLOCKED"
    ]
  },
  performedBy: {
    type: mongoose.Types.ObjectId,
    ref: "User"
  },
  fromState: String,
  toState: String,
  addedDate: { type: Date, required: true, default: () => new Date() },
  modifiedDate: { type: Date, required: true, default: () => new Date() },

});
const AuditLog = mongoose.model("audit_log", AuditLogSchema);


const RefreshTokenSchema = new Schema({
  token: {
    type: String,
    required: true,
    unique: true
  },
  userId: {
    type: mongoose.Types.ObjectId,
    ref: 'User',
    required: true
  },
  expiresAt: {
    type: Date,
    required: true
  },
  isRevoked: { type: Boolean, default: false },
  addedDate: { type: Date, required: true, default: () => new Date() },
  modifiedDate: { type: Date, required: true, default: () => new Date() },

});
const RefreshToken = mongoose.model("refresh_token", RefreshTokenSchema);


module.exports = {
  User,
  Request,
  ApprovalFlow,
  ApprovalAction,
  AuditLog,
  RefreshToken
};

