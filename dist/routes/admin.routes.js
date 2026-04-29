"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const admin_controller_1 = require("../controllers/admin.controller");
const auth_middleware_1 = require("../middleware/auth.middleware");
const role_middleware_1 = require("../middleware/role.middleware");
const router = (0, express_1.Router)();
// All routes in this file are Admin only
router.use(auth_middleware_1.authMiddleware);
router.use((0, role_middleware_1.checkRole)(['admin']));
router.get('/commission-config', admin_controller_1.getCommissionConfig);
router.put('/commission-config', admin_controller_1.updateCommissionConfig);
router.get('/kyc/pending', admin_controller_1.getPendingKYC);
router.put('/kyc/:id/status', admin_controller_1.updateKYCStatus);
exports.default = router;
