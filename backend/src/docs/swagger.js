import swaggerJSDoc from 'swagger-jsdoc';
import { config } from '../utils/config.js';

const definition = {
  openapi: '3.0.3',
  info: {
    title: 'Content Broadcasting API',
    version: '1.0.0',
    description:
      'Backend for a school-wide content broadcasting system. Teachers upload, principals approve, students fetch the currently-live content for any teacher.',
  },
  servers: [{ url: config.upload.publicBaseUrl, description: 'This server' }],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
    schemas: {
      User: {
        type: 'object',
        properties: {
          id:        { type: 'string', format: 'uuid' },
          name:      { type: 'string' },
          email:     { type: 'string', format: 'email' },
          role:      { type: 'string', enum: ['principal', 'teacher'] },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
      Content: {
        type: 'object',
        properties: {
          id:              { type: 'string', format: 'uuid' },
          title:           { type: 'string' },
          description:     { type: 'string', nullable: true },
          subject:         { type: 'string' },
          fileUrl:         { type: 'string' },
          filePath:        { type: 'string' },
          fileType:        { type: 'string' },
          fileSize:        { type: 'integer' },
          uploadedBy:      { type: 'string', format: 'uuid' },
          status:          { type: 'string', enum: ['uploaded', 'pending', 'approved', 'rejected'] },
          rejectionReason: { type: 'string', nullable: true },
          approvedBy:      { type: 'string', format: 'uuid', nullable: true },
          approvedAt:      { type: 'string', format: 'date-time', nullable: true },
          startTime:       { type: 'string', format: 'date-time', nullable: true },
          endTime:         { type: 'string', format: 'date-time', nullable: true },
          rotationMinutes: { type: 'integer', nullable: true },
          viewCount:       { type: 'integer' },
          createdAt:       { type: 'string', format: 'date-time' },
        },
      },
    },
  },
  security: [{ bearerAuth: [] }],
};

export const swaggerSpec = swaggerJSDoc({
  definition,
  apis: ['./src/routes/*.js'],
});
