import axios from 'axios';

// Asks auth-service who owns this token.
// 401 = the token is bad. 503 = auth-service did not answer, so the token may be fine.
async function verifyToken(req, res) {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token) {
    res.status(401).json({ success: false, message: 'No token provided' });
    return null;
  }
  try {
    const { data } = await axios.get(`${process.env.AUTH_SERVICE_URL}/verify-token`, {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 5000,
    });
    return data.user;
  } catch (error) {
    if (error.response?.status === 401) {
      res.status(401).json({ success: false, message: 'Invalid or expired token' });
    } else {
      console.error('auth-service call failed:', error.message);
      res.status(503).json({ success: false, message: 'Sign-in check is unavailable, try again shortly' });
    }
    return null;
  }
}

export const authenticateUser = async (req, res, next) => {
  const user = await verifyToken(req, res);
  if (!user) return;
  req.user = user;
  next();
};

export const authenticateRole = (allowedRoles = []) => async (req, res, next) => {
  const user = await verifyToken(req, res);
  if (!user) return;
  if (!allowedRoles.includes(user.role)) {
    return res.status(403).json({ success: false, message: 'Access denied: insufficient role' });
  }
  req.user = user;
  next();
};
