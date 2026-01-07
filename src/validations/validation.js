const Joi = require("joi");

const validateOneTimeRegistration = Joi.object({
    name: Joi.string().trim().required(),
    email: Joi.string().email().trim().required(),
    password: Joi.string().min(6).required(),
    //   role: Joi.string().valid("ADMIN", "MANAGER", "EMPLOYEE").default("EMPLOYEE"),
    managerId: Joi.string().optional().allow(null)
});

const validateLogin = Joi.object({
    email: Joi.string().required(),
    password: Joi.string().required(),
})

const validateNewUser=Joi.object({
    name:Joi.string().required(),
    email: Joi.string().required(),
    password: Joi.string().required(),
    managerId:Joi.string().optional().allow(null),
    role:Joi.string().required(),
})


module.exports = {
    validateOneTimeRegistration,
    validateLogin,
    validateNewUser
}