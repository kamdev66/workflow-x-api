const router = require("express").Router();


const authControllers = require("../controllers/auth.controller");
const isAuthenticated = require("../middleware/isAuthenticated");


router.post("/login", authControllers.login);
router.post('/refresh-token', authControllers.refreshToken);
router.get("/logout",isAuthenticated,authControllers.logout);
router.get("/profile", isAuthenticated, authControllers.fetchProfile);




module.exports = router;