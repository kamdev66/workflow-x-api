const path = require("path");
require("dotenv").config();
require("./src/connections/mongodb");
const express = require("express");
const httpContext = require("express-http-context");
const cors = require("cors"); // ✅ Add cors package
const {rateLimit,ipKeyGenerator}=require('express-rate-limit');
const corsOptions = require("./src/utils/cors");
const errorMiddleware = require("./src/error-handler/error-middleware");
var cookieParser = require('cookie-parser')


const app = express();
//  const logger = winston.createLogger({
//   level: "info",
//   format: winston.format.combine(
//     winston.format.timestamp(), // adds a timestamp property
//     winston.format.json()
//   ),
//   transports: [new winston.transports.Console()],
// });

app.use(cors(corsOptions));


// app.options("*", cors(corsOptions)); // preflight support
// app.use(cors(corsOptions));


app.use((err, req, res, next) => {
  if (err.message === "Not allowed by CORS") {
    return res.status(403).json({
      code: 403,
      message: "CORS policy blocked this request"
    });
  }
  next(err);
});


//Apply Rate limiting
const limiter = rateLimit({
  windowMs: 10 * 1000,        // 10 seconds
  limit: 5,                   // allow 5 requests
  keyGenerator: ipKeyGenerator,
  standardHeaders: true,
  legacyHeaders: false,
  message: "Too many requests, slow down"
});


app.use(limiter);


const adminRoutes = require("./src/routes/admin.routes");
const authRoutes = require("./src/routes/auth.routes");
const managerRoutes = require("./src/routes/manager.routes");// ROUTES
const employeeRoutes = require("./src/routes/employee.routes");




app.use(express.json({ limit: '100mb' }));
app.use(express.urlencoded({ limit: '100mb', extended: true }));
app.use(cookieParser());

//allow json and multipart-form data
// app.use(bodyParser.json());

//allow to use Static Files and login information
app.use(httpContext.middleware);

app.use("/api/admin",adminRoutes);
app.use("/api/auth",authRoutes);
app.use("/api/manager",managerRoutes);
app.use("/api/employee",employeeRoutes);


//here this is used when we want to confirm backend server is running or not via browser.
app.get("/", (req, resp) => {
    resp.status(200).send("Welcome to Workflow X APIs");
});

app.use(errorMiddleware)

const port = process.env.PORT || 8080;
var server = app.listen(port, () => {
    console.log(`Server Started : Listen on : ${port}`);
})