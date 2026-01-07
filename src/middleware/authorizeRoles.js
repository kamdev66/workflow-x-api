const { AuthError } = require("../error-handler");

module.exports.isAdmin=(req,res,next)=>{
  if(req?.user?.role!=='ADMIN'){
    return next(new AuthError('Access denied: Admin only!'))
  }
  next();
}


module.exports.isManager=(req,res,next)=>{
  console.log('req.user.role',req.user.role);
  if(req.user.role!=='MANAGER'){
    return next(new AuthError('Access denied: Manager only!'))
  }
  next();

}

module.exports.isEmployee=(req,res,next)=>{
  if(req.user.role!=='EMPLOYEE'){
    return next(new AuthError('Access denied: Employee only!'))
  }
  next();

}
