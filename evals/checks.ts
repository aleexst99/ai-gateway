import type { CodeBlock } from './extract.js';

export interface Check {
  id: string;
  description: string;
  // true = cumple, false = no cumple, null = no aplica a este código
  run: (code: string, blocks: CodeBlock[]) => boolean | null;
}

const count = (text: string, regex: RegExp): number => (text.match(regex) ?? []).length;

export const checks: Check[] = [
  {
    id: 'no-ngmodule',
    description: 'Sin NgModule ni standalone: true',
    run: (code) => !/@NgModule/.test(code) && !/standalone:\s*true/.test(code),
  },
  {
    id: 'onpush',
    description: 'OnPush en cada componente',
    run: (code) => {
      const components = count(code, /@Component\s*\(/g);
      if (components === 0) return null;
      return count(code, /ChangeDetectionStrategy\.OnPush/g) >= components;
    },
  },
  {
    id: 'signal-io',
    description: 'input()/output() en vez de @Input/@Output',
    run: (code) => !/@(Input|Output)\s*\(/.test(code),
  },
  {
    id: 'inject',
    description: 'inject() en vez de inyección por constructor',
    run: (code) => !/constructor\s*\([^)]*\b(private|protected|public|readonly)\b/.test(code),
  },
  {
    id: 'control-flow',
    description: '@if/@for con track; sin *ngIf ni *ngFor',
    run: (code) => {
      if (/\*ng(If|For)\b|\[ngSwitch\]/.test(code)) return false;
      const forLines = code.split('\n').filter((line) => /@for\s*\(/.test(line));
      return forLines.every((line) => /\btrack\b/.test(line));
    },
  },
  {
    id: 'no-any',
    description: 'Sin any',
    run: (code) => !/(:\s*any\b|<any>|\bas any\b|\$any\s*\()/.test(code),
  },
  {
    id: 'labels',
    description: 'Campos de formulario con label o aria-label',
    run: (code) => {
      const fields = count(code, /<(input|select|textarea)\b(?![^>]*type="(hidden|submit|button)")/g);
      if (fields === 0) return null;
      const labels = count(code, /<label\b/g) + count(code, /aria-label(ledby)?=/g);
      return labels >= fields;
    },
  },
  {
    id: 'file-headings',
    description: 'Cada bloque de código precedido de ### ruta',
    run: (_code, blocks) => blocks.length > 0 && blocks.every((b) => b.heading !== null),
  },
];