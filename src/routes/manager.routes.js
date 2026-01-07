const router = require("express").Router();


const managerController = require("../controllers/manager.controller");
const { isManager } = require("../middleware/authorizeRoles");
const isAuthenticated = require("../middleware/isAuthenticated");

//team Management (Core Employee Feature)

//View only Assigned Employees
router.get("/employee-list", isAuthenticated,isManager, managerController.getEmployeeList);

//Approval Responsibilities (CORE MANAGER FEATURE)
//View Pending Approvals Only requests where:currentApprover = MANAGER
// router.get("/approval-list", isAuthenticated,isManager, managerController.getApprovalList);


//view all request created by my team bydefault pending
router.get("/request-list",isAuthenticated,isManager, managerController.listTeamRequests);


//Approve Request
router.post("/approve-request/:requestId", isAuthenticated, managerController.approveRequest);
//Reject Request
router.post("/reject-request/:requestId", isAuthenticated,isManager, managerController.rejectRequest);


module.exports = router;