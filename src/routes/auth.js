import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { prisma } from "../prisma.js";
import { authRequired } from "../mw/auth.js";
import { id } from "effect/Fiber";

const r = Router();

function signToken(user) {
    return jwt.sign({
        id: user.id, email: user.email },
        process.env.JWT_SECRET,
        {expiresIn:process.env.JWT_EXPIRES || "7d"});
}

//post
r.post("/register",async (req,res)=>{
    try{
        const {email,password,name}=req.body || {};
        
        if (!email || !password || !name) {
            return res.status(400).json({error:"email, password and name are required"});
    }

    const existing=await prisma.user.findUnique({where:{email}});
    if (existing) {
        return res.status(409).json({error:"Email already in use"});
    }

    const hash = await bcrypt.hash(password,10);

    const user = await prisma.user.create({
        data:{email,name,password:hash},
        select:{id:true,email:true,name:true}

    });

    const token=signToken(user);
    
    return res.status(201).json({user,token});
    } catch (err) {
        console.error("POST auth erorr", err);
        return res.status(500).json({error:"Server error during registration"});
    }
});

r.post("/login",async(req,res)=>{
    try{
        const {email,password}=req.body||{};
        
        if (!email || !password) {
            return res.status(400).json({error:"email and password are required"});
        }
    

    const user=await prisma.user.findUnique({where:{email}});
    if(!user || !(await bcrypt.compare(password,user.password))) {
        return res.status(401).json({error:"Invalid email or password"});
    }

    const userPublic={id:user.id,email:user.email,name:user.name};
    const token=signToken(userPublic);
    
    return res.status(200).json({user:userPublic,token});
 } catch (err) {
        console.error("POST /login error:", err);
        return res.status(500).json({error:"Server error during login"});
    }
});


r.get("/me",authRequired,async(req,res)=>{
    try {
        const userId=req.user?.id;
        const me=await prisma.user.findUnique({
            where:{id:userId},
            select:{id:true,email:true,name:true,avatarUrl:true}
        });

        if (!me) {
            return res.status(404).json({error:"User not found"});
        }
        
        return res.status(200).json({user:me});
    } catch (err) {
        console.error("GET /me error:", err);
        return res.status(500).json({error:"Server error fetching user data"});
    }
});

export default r;
