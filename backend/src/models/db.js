const { PrismaClient } = require('@prisma/client');

// Shared connection pool for the application's Prisma models.
module.exports = new PrismaClient();
