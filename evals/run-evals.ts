import Anthropic from '@anthropic-ai/sdk';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { checks } from './checks.js';
import { extractBlocks } from './extract.js';

process.loadEnvFile('.env');
mkdirSync('evals/output', { recursive: true });

// --- Configuración de la eval ---
const SKILLS_PATH = '../ai-dev-assistant/src/assets/skills/default-skills.json';
const SKILL_IDS = ['angular-generator-basic', 'angular-generator'];
const TASKS = [
  'Crea un componente de lista de tareas: añadir tareas, marcarlas como completadas y filtrar por todas, pendientes o completadas.',
  'Crea un formulario de registro con nombre, email y contraseña, con validación y mensajes de error.',
  'Crea un componente que reciba una lista de productos como entrada y emita un evento al pulsar "Añadir al carrito".',
];
const RUNS = 3;
const MODEL = 'claude-haiku-5-5';
const MAX_TOKENS = 16000;

interface Skill {
  id: string;
  label: string;
  systemPrompt: string;
}

const skills = (JSON.parse(readFileSync(SKILLS_PATH, 'utf-8')) as Skill[])
  .filter((s) => SKILL_IDS.includes(s.id));

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

async function generate(system: string, task: string): Promise<string> {
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: MAX_TOKENS,
    system,
    messages: [{ role: 'user', content: task }],
  });

  const text = response.content
    .filter((b): b is Anthropic.TextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('');

  // Avisa siempre que la respuesta se haya cortado, aunque traiga algo de texto
  if (response.stop_reason === 'max_tokens') {
    console.warn(`  ⚠ Respuesta cortada por max_tokens (${response.usage.output_tokens} tokens)`);
  }

  if (!text) {
    console.warn(
      `  ⚠ Respuesta sin texto · stop_reason=${response.stop_reason}`,
      `· bloques=[${response.content.map((b) => b.type).join(', ')}]`,
      `· output_tokens=${response.usage.output_tokens}`,
    );
  }

  return text;
}

// results[skillId][checkId] = { pass, total }
const results: Record<string, Record<string, { pass: number; total: number }>> = {};

for (const skill of skills) {
  results[skill.id] = {};

  for (const [taskIndex, task] of TASKS.entries()) {
    for (let run = 1; run <= RUNS; run++) {
      console.log(`▶ ${skill.label} · tarea ${taskIndex + 1} · intento ${run}`);

      const text = await generate(skill.systemPrompt, task);
      const blocks = extractBlocks(text);
      const code = blocks.map((b) => b.code).join('\n');

      writeFileSync(`evals/output/${skill.id}-t${taskIndex + 1}-r${run}.md`, text);
      if (blocks.length === 0) console.warn('  ⚠ No se ha encontrado ningún bloque de código');

      for (const check of checks) {
        const result = blocks.length === 0 ? false : check.run(code, blocks);
        if (result === null) continue;

        const entry = (results[skill.id][check.id] ??= { pass: 0, total: 0 });
        entry.total++;
        if (result) entry.pass++;
      }
    }
  }
}

// --- Resultados ---
console.log('\nResultados por regla:');
console.table(
  checks.map((check) => {
    const row: Record<string, string> = { regla: check.description };
    for (const skill of skills) {
      const e = results[skill.id][check.id];
      row[skill.label] = e ? `${e.pass}/${e.total}` : '—';
    }
    return row;
  }),
);

console.log('Total:');
for (const skill of skills) {
  let pass = 0;
  let total = 0;
  for (const e of Object.values(results[skill.id])) {
    pass += e.pass;
    total += e.total;
  }
  console.log(`  ${skill.label}: ${pass}/${total} (${Math.round((pass / total) * 100)} %)`);
}