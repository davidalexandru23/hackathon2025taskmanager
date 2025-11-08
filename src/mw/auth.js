import jwt from 'jsonwebtoken';


export function authRequired(req, res, next) {
    const h = req.header.authorization || "";
    const token=h.startsWith("Bearer ") ? h.slice(7,h.length).trim():null;

    if (!token) {
        return res.status(401).json({error:"Authentication required"});
    }

    try {
        const payload=jwt.verify(token,process.env.JWT_SECRET);
        req.user=payload;
        next();
    } catch {
        return res.status(401).json({error:"Invalid  token"});
    }
}
