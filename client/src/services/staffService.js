import api from './api';

const data = (p) => p.then((r) => r.data);

/* Staff (workers), logins, attendance, salary */
export const myStaffProfile = () => data(api.get('/admin/staff/me'));
export const listStaff = (params = {}) => data(api.get('/admin/staff', { params }));
export const createStaff = (body) => data(api.post('/admin/staff', body));
export const getStaff = (id) => data(api.get(`/admin/staff/${id}`));
export const updateStaff = (id, body) => data(api.patch(`/admin/staff/${id}`, body));
export const setStaffLogin = (id, body) => data(api.put(`/admin/staff/${id}/login`, body));
export const removeStaffLogin = (id) => data(api.delete(`/admin/staff/${id}/login`));
export const staffJobs = (id, params = {}) => data(api.get(`/admin/staff/${id}/jobs`, { params }));

export const dayAttendance = (date) => data(api.get('/admin/staff/attendance', { params: { date } }));
export const markAttendance = (body) => data(api.put('/admin/staff/attendance', body));
export const monthAttendance = (params = {}) => data(api.get('/admin/staff/attendance/month', { params }));

export const salarySheet = (month) => data(api.get('/admin/staff/salary', { params: { month } }));
export const finalizeSalary = (id, body) => data(api.post(`/admin/staff/${id}/salary`, body));
export const addStaffTxn = (id, body) => data(api.post(`/admin/staff/${id}/txns`, body));
export const voidStaffTxn = (txnId, reason) => data(api.post(`/admin/staff/txns/${txnId}/void`, { reason }));
export const salarySlip = (id, month) => data(api.get(`/admin/staff/${id}/slip`, { params: { month } }));
