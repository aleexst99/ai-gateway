import type Anthropic from '@anthropic-ai/sdk';

// La ficha que ve Claude: nombre, descripción y qué datos acepta
export const getNpmPackageTool: Anthropic.Tool = {
  name: 'get_npm_package',
  description:
    'Obtiene la información de la última versión publicada de un paquete de npm: ' +
    'nombre, versión y descripción. Úsala cuando el usuario pregunte por la versión ' +
    'actual de una librería de JavaScript o TypeScript, o quiera saber qué hace un ' +
    'paquete concreto. Necesita el nombre exacto del paquete.',
  input_schema: {
    type: 'object',
    properties: {
      name: {
        type: 'string',
        description:
          'Nombre exacto del paquete en npm, incluido el scope si lo tiene. ' +
          'Por ejemplo "rxjs" o "@angular/core"',
      },
    },
    required: ['name'],
  },
};

// La función real que ejecuta tu código cuando Claude la pide
export async function getNpmPackage(input: { name: string }): Promise<string> {
  const url = `https://registry.npmjs.org/${input.name}/latest`;

  const res = await fetch(url);

  if (!res.ok) {
    throw new Error(`npm registry error: ${res.status}`);
  }

  const data = (await res.json()) as {
    name: string;
    version: string;
    description: string;
  };

  return JSON.stringify({
    name: data.name,
    version: data.version,
    description: data.description,
  });
}