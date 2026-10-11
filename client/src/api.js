import axios from 'axios';
import { getAuthHeader } from './authHeader';

export const API_BASE = process.env.REACT_APP_API_URL || 'http://localhost:3000';

// Calls an /api/v1/<area> route with the signed-in user's ID token.
// Throws an Error carrying the server's message on failure.
function apiFor(area) {
  return async function call(method, path, body) {
    const headers = await getAuthHeader();
    try {
      const res = await axios({ method, url: `${API_BASE}/api/v1/${area}${path}`, data: body, headers });
      return res.data;
    } catch (e) {
      throw new Error(e.response?.data?.error || 'Request failed');
    }
  };
}

export const staffApi    = apiFor('staff');    // front desk (admin or doctor)
export const clinicalApi = apiFor('clinical'); // doctor only
