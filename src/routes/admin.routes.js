const router = require("express").Router();


const adminControllers = require("../controllers/admin.controller");
const { isAdmin } = require("../middleware/authorizeRoles");
const isAuthenticated = require("../middleware/isAuthenticated");
// router.use(isAdmin);


router.post("/one-time-insert", adminControllers.oneTimeRegistered);
// router.post("/add-admin", isAuthenticated, adminControllers.insertNewAdmin);
router.post("/admin-login", adminControllers.adminLogin);
router.post('/refresh-token', adminControllers.refreshToken);
router.get("/logout-admin",isAuthenticated,adminControllers.logoutAdmin);


//manager crud
router.post("/add-user", isAuthenticated,isAdmin, adminControllers.insertNewUser);
router.get("/user-list", isAuthenticated,isAdmin, adminControllers.getUserList);
router.put("/update-user/:userId", isAuthenticated,isAdmin, adminControllers.updateUserById);
router.patch("/block-user/:userId", isAuthenticated,isAdmin, adminControllers.blockUnblockUser);
router.delete("/delete-user/:userId", isAuthenticated,isAdmin, adminControllers.deleteUser);

//reequest crud
// router.get("/request-list", isAuthenticated,isAdmin, adminControllers.getRequestList);
// router.get("/request-detail/:requestId", isAuthenticated,isAdmin, adminControllers.getRequestDetail);


//approval flow
router.post("/create-approval-flow", isAuthenticated,isAdmin, adminControllers.insertNewApprovalFlow);
router.get("/approval-flow-list", isAuthenticated,isAdmin, adminControllers.getApprovalFlowList);
router.patch("/update-approval-flow/:flowId", isAuthenticated,isAdmin, adminControllers.updateApprovalFlowID);


//audit logs
router.get("/audit-logs-list", isAuthenticated,isAdmin, adminControllers.getAllAuditLogs);


module.exports = router;