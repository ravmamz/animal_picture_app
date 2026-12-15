import { ANIMALS } from './animals.js';

/** OpenAPI 3 description of the public API, served at /api/openapi.json and /api/docs. */
export function buildOpenApiSpec(maxCount: number) {
  const animalParam = {
    name: 'animal',
    in: 'path',
    required: true,
    schema: { type: 'string', enum: [...ANIMALS] },
  };
  const error = (description: string) => ({
    description,
    content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
  });
  const image = {
    description: 'Image bytes',
    content: {
      'image/*': { schema: { type: 'string', format: 'binary' } },
    },
  };

  return {
    openapi: '3.0.3',
    info: {
      title: 'Animal Picture App',
      version: '1.0.0',
      description: 'Fetch, store and retrieve random pictures of cats, dogs and bears.',
    },
    paths: {
      '/api/pictures': {
        post: {
          summary: 'Fetch pictures from the upstream API and save them',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['animal'],
                  properties: {
                    animal: { type: 'string', enum: [...ANIMALS] },
                    count: { type: 'integer', minimum: 1, maximum: maxCount, default: 1 },
                  },
                },
                example: { animal: 'bear', count: 3 },
              },
            },
          },
          responses: {
            '201': {
              description: 'Pictures saved. `errors` is present when some downloads failed.',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      pictures: { type: 'array', items: { $ref: '#/components/schemas/Picture' } },
                      errors: { type: 'array', items: { type: 'string' } },
                    },
                  },
                },
              },
            },
            '400': error('Invalid animal or count'),
            '502': error('Every upstream download failed'),
          },
        },
      },
      '/api/pictures/{animal}/latest': {
        get: {
          summary: 'Metadata of the most recently saved picture of an animal',
          parameters: [animalParam],
          responses: {
            '200': {
              description: 'Latest picture',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/Picture' } },
              },
            },
            '400': error('Unknown animal'),
            '404': error('No picture of this animal saved yet'),
          },
        },
      },
      '/api/pictures/{animal}/latest/image': {
        get: {
          summary: 'Image bytes of the most recently saved picture of an animal',
          parameters: [animalParam],
          responses: {
            '200': image,
            '400': error('Unknown animal'),
            '404': error('No picture of this animal saved yet'),
          },
        },
      },
      '/api/pictures/{id}/image': {
        get: {
          summary: 'Image bytes of a saved picture',
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'integer', minimum: 1 } },
          ],
          responses: {
            '200': image,
            '400': error('Invalid id'),
            '404': error('Picture not found'),
          },
        },
      },
      '/health': {
        get: {
          summary: 'Service and database health',
          responses: {
            '200': { description: 'Healthy' },
            '503': { description: 'Database unreachable' },
          },
        },
      },
    },
    components: {
      schemas: {
        Picture: {
          type: 'object',
          properties: {
            id: { type: 'integer', example: 42 },
            animal: { type: 'string', enum: [...ANIMALS] },
            contentType: { type: 'string', example: 'image/jpeg' },
            sizeBytes: { type: 'integer', example: 18234 },
            sourceUrl: { type: 'string', example: 'https://placebear.com/412/305' },
            createdAt: { type: 'string', format: 'date-time' },
            imageUrl: { type: 'string', example: '/api/pictures/42/image' },
          },
        },
        Error: {
          type: 'object',
          properties: { error: { type: 'string' } },
        },
      },
    },
  };
}
