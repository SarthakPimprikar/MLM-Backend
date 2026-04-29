"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getMe = exports.register = exports.verifyOTP = exports.sendOTP = void 0;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const User_1 = __importDefault(require("../models/User"));
const Wallet_1 = __importDefault(require("../models/Wallet"));
const EPin_1 = __importDefault(require("../models/EPin"));
// In-memory OTP store (replace with Redis in production)
const otpStore = new Map();
const sendOTP = async (req, res) => {
    try {
        const { mobile } = req.body;
        if (!mobile || !/^[6-9]\d{9}$/.test(mobile)) {
            return res.status(400).json({ success: false, message: 'Invalid Indian mobile number' });
        }
        // Generate 6-digit OTP
        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        // Store in otpStore with 5 min expiry
        otpStore.set(mobile, { otp, expiresAt: Date.now() + 300000 });
        console.log(`[AUTH] OTP for ${mobile}: ${otp}`);
        // TODO: Integrate SMS gateway here
        // In development, return OTP (remove in production)
        return res.status(200).json({
            success: true,
            message: 'OTP sent successfully',
            data: { otp: process.env.NODE_ENV === 'development' ? otp : undefined }
        });
    }
    catch (error) {
        console.error('[AUTH] sendOTP Error:', error);
        return res.status(500).json({ success: false, message: 'Server error', error: error.message });
    }
};
exports.sendOTP = sendOTP;
const verifyOTP = async (req, res) => {
    try {
        const { mobile, otp } = req.body;
        const stored = otpStore.get(mobile);
        if (!stored || stored.expiresAt < Date.now()) {
            return res.status(400).json({ success: false, message: 'OTP expired or not found' });
        }
        console.log(`[AUTH] Verifying OTP for ${mobile}: Received=${otp}, Stored=${stored.otp}`);
        if (stored.otp !== otp.toString()) {
            return res.status(400).json({ success: false, message: 'Invalid OTP' });
        }
        // OTP verified, clear it
        otpStore.delete(mobile);
        const user = await User_1.default.findOne({ mobile }).lean();
        if (!user) {
            return res.status(200).json({
                success: true,
                message: 'Mobile verified, please register',
                registered: false
            });
        }
        // Generate JWT
        const token = jsonwebtoken_1.default.sign({ userId: user._id, role: user.role, rank: user.rank }, process.env.JWT_SECRET || 'secret', { expiresIn: '7d' });
        // Set httpOnly cookie
        res.cookie('auth_token', token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'strict',
            maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
        });
        return res.status(200).json({
            success: true,
            registered: true,
            data: {
                id: user._id,
                name: user.name,
                role: user.role,
                rank: user.rank,
                memberId: user.memberId
            }
        });
    }
    catch (error) {
        console.error('[AUTH] verifyOTP Error:', error);
        return res.status(500).json({ success: false, message: 'Server error', error: error.message });
    }
};
exports.verifyOTP = verifyOTP;
const register = async (req, res) => {
    try {
        const { name, mobile, email, referrerId, ePinCode, state } = req.body;
        if (!name || !mobile) {
            return res.status(400).json({ success: false, message: 'Name and mobile are required' });
        }
        const existingUser = await User_1.default.findOne({ mobile });
        if (existingUser) {
            return res.status(400).json({ success: false, message: 'Mobile already registered' });
        }
        // Validate Referrer
        let referrer = null;
        if (referrerId) {
            referrer = await User_1.default.findOne({ memberId: referrerId });
            if (!referrer) {
                return res.status(400).json({ success: false, message: 'Referrer not found' });
            }
        }
        // Validate E-Pin if provided
        let epin = null;
        if (ePinCode) {
            epin = await EPin_1.default.findOne({ pinCode: ePinCode, status: 'unused' });
            if (!epin) {
                return res.status(400).json({ success: false, message: 'Invalid or used E-Pin' });
            }
        }
        // Generate unique memberId (CB-HCC-XXXX)
        const lastUser = await User_1.default.findOne({ role: 'hcc' }).sort({ createdAt: -1 });
        let nextNum = 1001;
        if (lastUser && lastUser.memberId) {
            const match = lastUser.memberId.match(/\d+$/);
            if (match)
                nextNum = parseInt(match[0]) + 1;
        }
        const memberId = `CB-HCC-${nextNum}`;
        // Create User
        const newUser = new User_1.default({
            name,
            mobile,
            email,
            memberId,
            referrerId: referrer ? referrer._id : undefined,
            state,
            role: 'hcc',
            rank: 'HCC',
            status: 'active',
            kycStatus: 'not_submitted'
        });
        await newUser.save();
        // Create Wallet
        await Wallet_1.default.create({ user: newUser._id });
        // Mark E-Pin as used
        if (epin) {
            epin.status = 'used';
            epin.usedBy = newUser._id;
            epin.usedDate = new Date();
            await epin.save();
        }
        // Update referrer's team size
        if (referrer) {
            referrer.teamSize += 1;
            await referrer.save();
        }
        return res.status(201).json({
            success: true,
            message: 'Registration successful',
            user: { memberId: newUser.memberId, name: newUser.name }
        });
    }
    catch (error) {
        console.error('[AUTH] register Error:', error);
        return res.status(500).json({ success: false, message: 'Server error', error: error.message });
    }
};
exports.register = register;
const getMe = async (req, res) => {
    try {
        const user = await User_1.default.findById(req.user._id)
            .populate('referrerId', 'name memberId rank')
            .lean();
        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }
        return res.status(200).json({ success: true, data: user });
    }
    catch (error) {
        console.error('[AUTH] getMe Error:', error);
        return res.status(500).json({ success: false, message: 'Server error', error: error.message });
    }
};
exports.getMe = getMe;
