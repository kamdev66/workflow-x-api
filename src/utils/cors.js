const allowedOrigins = [
  "http://localhost:8081",        // local frontend
  "http://localhost:3000",        // optional
];

const corsOptions = {
  origin: function (origin, callback) {
    // allow requests with no origin (mobile apps, curl, postman)
    if (!origin) return callback(null, true);

    if (allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error("Not allowed by CORS"));
    }
  },

  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],

  allowedHeaders: [
    "Content-Type",
    "Authorization",
    "X-Requested-With"
  ],

  credentials: true,

  maxAge: 86400 // cache preflight for 24 hours
};

module.exports = corsOptions;
