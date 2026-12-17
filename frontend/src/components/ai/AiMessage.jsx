import { Fragment, memo } from 'react';

function inline(text) {
  return text.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/g).map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={index}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) return <code key={index}>{part.slice(1, -1)}</code>;
    return <Fragment key={index}>{part}</Fragment>;
  });
}

const rows = line => line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(cell => cell.trim().replace(/\\\|/g, '|'));
const separator = line => line.includes('|') && rows(line).every(cell => /^:?-{3,}:?$/.test(cell));
const listItem = /^(\d+[.)]|[-*+])\s+(.+)$/;
const heading = /^#{1,6}\s+(.+)$/;

export default memo(function AiMessage({ content }) {
  const lines = String(content || '').split(/\r?\n/);
  const blocks = [];
  for (let i = 0; i < lines.length;) {
    const key = i;
    const line = lines[i].trim();
    if (!line) {
      i++;
    } else if (line.startsWith('```')) {
      const code = [];
      for (i++; i < lines.length && !lines[i].trim().startsWith('```'); i++) code.push(lines[i]);
      i++;
      blocks.push(<pre key={key}><code>{code.join('\n')}</code></pre>);
    } else if (line.includes('|') && lines[i + 1] && separator(lines[i + 1])) {
      const headers = rows(line);
      const data = [];
      for (i += 2; i < lines.length && lines[i].includes('|'); i++) data.push(rows(lines[i]));
      blocks.push(<div key={key} className="cafe-copilot-table" tabIndex={0} role="region" aria-label="Bảng kết quả">
        <table>
          <thead><tr>{headers.map((cell, column) => <th scope="col" key={column}>{inline(cell)}</th>)}</tr></thead>
          <tbody>{data.map((row, index) => <tr key={index}>
            {headers.map((_, column) => <td key={column}>{inline(row[column] || '')}</td>)}
          </tr>)}</tbody>
        </table>
      </div>);
    } else if (heading.test(line)) {
      blocks.push(<h3 key={key}>{inline(line.match(heading)[1])}</h3>);
      i++;
    } else if (listItem.test(line)) {
      const ordered = /^\d/.test(line);
      const items = [];
      while (i < lines.length) {
        const match = lines[i].trim().match(listItem);
        if (!match || /^\d/.test(match[1]) !== ordered) break;
        items.push(<li key={i}>{inline(match[2])}</li>);
        i++;
      }
      const List = ordered ? 'ol' : 'ul';
      blocks.push(<List key={key} start={ordered ? parseInt(line, 10) : undefined}>{items}</List>);
    } else {
      const paragraph = [line];
      for (i++; i < lines.length; i++) {
        const next = lines[i].trim();
        if (!next || heading.test(next) || listItem.test(next) || next.startsWith('```') ||
          (next.includes('|') && lines[i + 1] && separator(lines[i + 1]))) break;
        paragraph.push(next);
      }
      blocks.push(<p key={key}>{inline(paragraph.join('\n'))}</p>);
    }
  }
  return <div className="cafe-copilot-rich">{blocks}</div>;
});
