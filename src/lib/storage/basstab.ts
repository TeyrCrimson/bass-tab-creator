// `.basstab.json`: versioned file format, validated against schema/basstab.v1.json.
import Ajv from 'ajv';
import schema from '../../../schema/basstab.v1.json';
import { SCHEMA_VERSION, type Score } from '$lib/model';

const validator = new Ajv({ strict: false, allErrors: true }).compile(schema);

export function validate(data: unknown): Score {
	if (data && typeof data === 'object' && 'version' in data && data.version !== SCHEMA_VERSION)
		throw new Error(`This file is .basstab.json version ${String(data.version)}; this app reads version ${SCHEMA_VERSION}`);
	if (!validator(data)) throw new Error('Not a valid .basstab.json: ' + validator.errors!.map((e) => `${e.instancePath || '/'} ${e.message}`).join('; '));
	return data as unknown as Score;
}

export const serialize = (s: Score) => JSON.stringify(s, null, '\t') + '\n';
export const parse = (text: string) => validate(JSON.parse(text));
export const fileName = (s: Score) => `${(s.title || 'untitled').replace(/[^\w-]+/g, '-').toLowerCase()}.basstab.json`;
