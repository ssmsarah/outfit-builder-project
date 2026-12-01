import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import User from "../models/User.js";
import { verifyGoogleToken } from "../services/googleAuthService.js";

// The user fields that are safe to send to the browser
export const toUserResponse = (user) => ({
  id: user._id,
  name: user.name,
  storeName: user.storeName,
  email: user.email,
  phone: user.phone,
  address: user.address,
  panVat: user.panVat,
  role: user.role,
  sellerStatus: user.sellerStatus,
});

// Signs the JWT and returns the same response shape for every login method.
const sendSession = (res, user, status = 200, message = "Login successful") => {
  const token = jwt.sign(
    {
      userId: user._id,
      role: user.role,
    },
    process.env.JWT_SECRET,
    {
      expiresIn: "7d",
    }
  );

  res.status(status).json({
    message,
    token,
    user: toUserResponse(user),
  });
};

export const signup = async (req, res) => {
  try {
    const {
      name,
      storeName,
      email,
      phone,
      address,
      panVat,
      password,
    } = req.body;

    // Anyone can call this, so it may only create shoppers and sellers.
    // Admins are created with scripts/createAdmin.js.
    const role = req.body.role === "seller" ? "seller" : "user";

    // Basic validation
    if (!name || !email || !password) {
      return res.status(400).json({
        message: "Name, email and password are required",
      });
    }

    if (typeof password !== "string" || password.length < 6) {
      return res.status(400).json({
        message: "Password must be at least 6 characters long",
      });
    }

    // Seller-specific validation
    if (role === "seller") {
      if (!storeName || !phone || !address || !panVat) {
        return res.status(400).json({
          message:
            "Store name, phone, address and PAN/VAT number are required for sellers",
        });
      }
    }

    // Check existing email
    const existingUser = await User.findOne({ email });

    if (existingUser) {
      return res.status(409).json({
        message: "Email is already registered",
      });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    // Create user
    const user = await User.create({
      name,
      storeName: role === "seller" ? storeName : undefined,
      email,
      phone: role === "seller" ? phone : undefined,
      address: role === "seller" ? address : undefined,
      panVat: role === "seller" ? panVat : undefined,
      password: hashedPassword,
      role,

      // Sellers start as pending
      sellerStatus: role === "seller" ? "pending" : undefined,
    });

    // Sellers must wait for approval; shoppers are signed in straight away
    if (role === "seller") {
      return res.status(201).json({
        message:
          "Seller account created successfully. Your account is under verification.",
        user: toUserResponse(user),
      });
    }

    sendSession(res, user, 201, "Account created successfully");
  } catch (error) {
    res.status(500).json({
      message: "Signup failed",
      error: error.message,
    });
  }
};

export const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    const user = await User.findOne({ email });

    if (!user) {
      return res.status(401).json({
        message: "Invalid email or password",
      });
    }

    // Accounts created with Google have no password
    if (!user.password) {
      return res.status(401).json({
        message: "This account uses Google. Please use Continue with Google.",
      });
    }

    // Check password
    const passwordMatch = await bcrypt.compare(
      password,
      user.password
    );

    if (!passwordMatch) {
      return res.status(401).json({
        message: "Invalid email or password",
      });
    }

    if (user.isBlocked) {
      return res.status(403).json({
        message: "Your account has been blocked. Please contact support.",
      });
    }

    // Seller verification check
    if (user.role === "seller") {
      if (user.sellerStatus === "pending") {
        return res.status(403).json({
          message:
            "Your seller account is waiting for admin approval.",
        });
      }

      if (user.sellerStatus === "rejected") {
        return res.status(403).json({
          message:
            "Your seller account has been rejected. Please contact support.",
        });
      }
    }

    sendSession(res, user);
  } catch (error) {
    res.status(500).json({
      message: "Login failed",
      error: error.message,
    });
  }
};

export const googleLogin = async (req, res) => {
  try {
    const clientId = process.env.GOOGLE_CLIENT_ID;

    if (!clientId) {
      return res.status(503).json({
        message: "Google sign-in is not configured on the server",
      });
    }

    const { credential } = req.body;

    if (!credential) {
      return res.status(400).json({
        message: "Google credential is required",
      });
    }

    const profile = await verifyGoogleToken(credential, clientId);

    if (!profile?.sub || !profile.email || profile.email_verified !== true) {
      return res.status(401).json({
        message: "Google sign-in failed. Please try again.",
      });
    }

    const email = profile.email.toLowerCase();

    let user =
      (await User.findOne({ googleId: profile.sub })) ||
      (await User.findOne({ email }));

    if (!user) {
      user = await User.create({
        name: profile.name || email.split("@")[0],
        email,
        googleId: profile.sub,
        role: "user",
        sellerStatus: undefined,
      });

      return sendSession(res, user);
    }

    if (user.isBlocked) {
      return res.status(403).json({
        message: "Your account has been blocked. Please contact support.",
      });
    }

    // Google sign-in is for shoppers only
    if (user.role !== "user") {
      return res.status(403).json({
        message: `Please use the ${user.role} login page with your password.`,
      });
    }

    if (user.googleId !== profile.sub) {
      // Same email, different Google account
      if (user.googleId) {
        return res.status(409).json({
          message: "This email is linked to a different Google account.",
        });
      }

      // First Google sign-in for an existing account. Signup does not verify
      // email addresses, so someone else may have set this password. Google
      // has verified the owner, so link the account and remove the password.
      user.googleId = profile.sub;
      user.password = undefined;
      await user.save();
    }

    sendSession(res, user);
  } catch (error) {
    res.status(500).json({
      message: "Google sign-in failed",
      error: error.message,
    });
  }
};
