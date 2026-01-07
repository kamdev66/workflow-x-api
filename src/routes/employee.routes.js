const router = require("express").Router();


const employeeControllers = require("../controllers/employee.controller");
const { isEmployee } = require("../middleware/authorizeRoles");
const isAuthenticated = require("../middleware/isAuthenticated");

//Request Management (Core Employee Feature)
//Create Request (DRAFT)
router.post("/create-request", isAuthenticated,isEmployee, employeeControllers.insertNewRequest);
// Update Request (Only DRAFT)
router.put("/update-request/:requestId", isAuthenticated,isEmployee, employeeControllers.updateDraftRequest);

//Submit Request
router.post("/submit-request/:requestId", isAuthenticated,isEmployee, employeeControllers.submitRequest);

//delete request ONLY before SUBMITTED
router.delete("/delete-request/:requestId", isAuthenticated,isEmployee, employeeControllers.deleteDraftRequest);

//get all own request 
router.get("/request-list", isAuthenticated,isEmployee, employeeControllers.getMyRequests);

//View Single Request (with history)
router.get("/request-details/:requestId", isAuthenticated,isEmployee, employeeControllers.getRequestById);



module.exports = router;