export interface CodeBlock {
    heading: string | null;
    code: string;
  }
  
  // Saca cada bloque ```...``` de la respuesta, con el encabezado ### que lo precede (si lo hay)
  export function extractBlocks(text: string): CodeBlock[] {
    const blocks: CodeBlock[] = [];
    const regex = /```[\w-]*\n([\s\S]*?)```/g;
    let match: RegExpExecArray | null;
  
    while ((match = regex.exec(text)) !== null) {
      const before = text.slice(0, match.index).trimEnd();
      const lastLine = before.split('\n').at(-1) ?? '';
      const heading = /^###\s+\S+/.test(lastLine) ? lastLine.replace(/^###\s+/, '').trim() : null;
  
      blocks.push({ heading, code: match[1] });
    }
  
    return blocks;
  }