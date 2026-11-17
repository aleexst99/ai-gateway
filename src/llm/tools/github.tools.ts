import Anthropic from '@anthropic-ai/sdk';

// La ficha que ve Claude: nombre, descripción y qué datos acepta
export const searchRepositoriesTool: Anthropic.Tool = {
  name: 'search_repositories',
  description:
    'Busca repositorios públicos en GitHub por palabras clave. ' +
    'Úsala cuando el usuario quiera encontrar librerías, proyectos de ejemplo ' +
    'o repositorios sobre un tema. Devuelve los 5 más populares por estrellas.',
  input_schema: {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        description: 'Palabras clave de búsqueda, por ejemplo "angular signals state management"',
      },
      language: {
        type: 'string',
        description: 'Lenguaje de programación para filtrar, por ejemplo "TypeScript". Opcional.',
      },
    },
    required: ['query'],
  },
};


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
export async function searchRepositories(input: {
  query: string;
  language?: string;
}): Promise<string> {
  const q = input.language ? `${input.query} language:${input.language}` : input.query;
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=stars&per_page=5`;

  const res = await fetch(url, {
    headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'ai-dev-assistant',
    },
  });

  if (!res.ok) {
    throw new Error(`GitHub API error: ${res.status}`);
  }

  const data = (await res.json()) as {
    items: Array<{
      full_name: string;
      description: string | null;
      stargazers_count: number;
      language: string | null;
      html_url: string;
    }>;
  };

  const repos = data.items.map((r) => ({
    name: r.full_name,
    description: r.description,
    stars: r.stargazers_count,
    language: r.language,
    url: r.html_url,
  }));

  return JSON.stringify(repos);
}

export async function getNpmPackage(input: {
    name: string;
  }): Promise<string> {
    const url = `https://registry.npmjs.org/${input.name}/latest`;
  
    const res = await fetch(url);
  
    if (!res.ok) {
      throw new Error(`Npm package error: ${res.status}`);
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