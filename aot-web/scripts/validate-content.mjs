import { readFile, readdir } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const dataRoot = join(root, 'src', 'data');

// Required text fields for each item, by data file (path relative to src/data).
const requiredByFile = {
  'events.json': ['id', 'title', 'date', 'location', 'description'],
  'awards.json': ['id', 'title', 'year', 'description', 'imageUrl'],
  'collaborations.json': ['id', 'name', 'logoUrl', 'type'],
  'activities/timeline.json': ['year', 'title', 'description'],
};
// Every other file in activities/ is an event category (workshops, competitions, ...).
const activityCategoryFields = ['id', 'title', 'year', 'description', 'image'];
const teamMemberFields = ['id', 'name', 'role', 'imageUrl'];

const errors = [];
const report = (file, where, message) => errors.push(`${file}${where}: ${message}`);

const isBlank = (value) => typeof value !== 'string' || value.trim() === '';
const isDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));

function checkLink(file, where, field, value) {
  if (value === undefined) return;
  if (isBlank(value) || !/^https:\/\/\S+$/.test(value)) {
    report(file, where, `${field} must be a full https:// link (or be left out)`);
  } else if (/^https:\/\/(www\.)?example\.(com|org)\b/.test(value)) {
    report(file, where, `${field} is still a placeholder (${value})`);
  }
}

function checkRequired(file, where, record, fields) {
  for (const field of fields) {
    if (isBlank(record[field])) report(file, where, `missing ${field}`);
  }
}

function checkItems(file, items, fields) {
  if (!Array.isArray(items)) {
    report(file, '', 'expected a list');
    return;
  }

  const ids = new Set();
  items.forEach((item, index) => {
    const where = `[${index}]`;
    if (!item || typeof item !== 'object') {
      report(file, where, 'expected an object');
      return;
    }

    checkRequired(file, where, item, fields);

    if (item.id) {
      if (ids.has(item.id)) report(file, where, `duplicate id ${item.id}`);
      ids.add(item.id);
    }
    if (item.date !== undefined && !isDate(item.date)) {
      report(file, where, `date must be YYYY-MM-DD (got ${JSON.stringify(item.date)})`);
    }
    checkLink(file, where, 'registrationUrl', item.registrationUrl);
  });
}

function checkTeamTerm(file, term, expectedTerm) {
  if (!term || typeof term !== 'object' || Array.isArray(term)) {
    report(file, '', 'expected an object with "session" and "sections"');
    return;
  }
  if (term.term !== expectedTerm) {
    report(file, '', `term must be "${expectedTerm}" to match the file name (got ${JSON.stringify(term.term)})`);
  }
  if (isBlank(term.session)) report(file, '', 'missing session');
  if (!Array.isArray(term.sections) || term.sections.length === 0) {
    report(file, '', 'needs at least one section');
    return;
  }

  const ids = new Set();
  term.sections.forEach((section, s) => {
    if (isBlank(section?.title)) report(file, `.sections[${s}]`, 'missing title');
    if (!Array.isArray(section?.members)) {
      report(file, `.sections[${s}]`, 'members must be a list');
      return;
    }

    section.members.forEach((member, m) => {
      const where = `.sections[${s}].members[${m}]`;
      checkRequired(file, where, member, teamMemberFields);
      if (member.id) {
        if (ids.has(member.id)) report(file, where, `duplicate id ${member.id}`);
        ids.add(member.id);
      }
      if (member.email !== undefined && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(member.email)) {
        report(file, where, `email is not a valid address (${JSON.stringify(member.email)})`);
      }
      checkLink(file, where, 'linkedinUrl', member.linkedinUrl);
    });
  });
}

async function findJsonFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await findJsonFiles(path));
    else if (entry.name.endsWith('.json')) files.push(path);
  }
  return files;
}

for (const path of await findJsonFiles(dataRoot)) {
  const file = relative(root, path).replaceAll('\\', '/');
  const key = relative(dataRoot, path).replaceAll('\\', '/');

  let content;
  try {
    content = JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    report(file, '', `invalid JSON (${error.message})`);
    continue;
  }

  if (key.startsWith('team/')) {
    checkTeamTerm(file, content, key.slice('team/'.length, -'.json'.length));
  } else if (requiredByFile[key]) {
    checkItems(file, content, requiredByFile[key]);
  } else if (key.startsWith('activities/')) {
    checkItems(file, content, activityCategoryFields);
  } else if (Array.isArray(content)) {
    checkItems(file, content, []);
  }
}

if (errors.length > 0) {
  console.error(`Content validation found ${errors.length} problem(s):\n` + errors.join('\n'));
  process.exitCode = 1;
} else {
  console.log('Content JSON validation passed.');
}
