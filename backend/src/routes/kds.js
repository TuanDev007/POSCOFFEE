const express = require('express');
const { verifyToken } = require('../middleware/auth');
const ctrl = require('../controllers/kdsController');

const router = express.Router();
router.get('/tickets', verifyToken, ctrl.getTickets);
router.get('/service-queue', verifyToken, ctrl.getServiceQueue);
router.put('/tickets/:id/served', verifyToken, ctrl.putTicketsServed);
router.put('/tickets/:id/claim', verifyToken, ctrl.putTicketsClaim);
router.put('/tickets/:id/stage', verifyToken, ctrl.putTicketsStage);
router.put('/tickets/:ticketId/items/:lineId/done', verifyToken, ctrl.putTicketsItemsDone);

module.exports = router;
