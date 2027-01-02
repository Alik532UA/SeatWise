// @vitest-environment node
// src/svelte-core.test.ts — GATE-SVELTE-SOURCES (SVELTE-CORE-v11 § 6)
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import ts from 'typescript';
import { parse } from 'svelte/compiler';

const walk = (dir: string, out: string[] = []): string[] => {
	for (const name of readdirSync(dir)) {
		const p = join(dir, name);
		if (statSync(p).isDirectory()) walk(p, out);
		else out.push(p.split('\\').join('/'));
	}
	return out;
};
const files = walk('src').filter(
	(f) =>
		/\.(ts|svelte)$/.test(f) &&
		!/\.(test|spec)\.ts$/.test(f) &&
		!f.endsWith('.d.ts') &&
		!f.includes('/paraglide/') &&
		!/^src\/service-worker\.(ts|js)$/.test(f)
);
const SERVICES = 'src/lib/services/';

/** Скрипти файлу як AST TypeScript: коментарі не є вузлами, тож гейт їх не читає. */
function scriptsOf(file: string): ts.SourceFile[] {
	const text = readFileSync(file, 'utf8');
	if (!file.endsWith('.svelte'))
		return [ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)];
	const ast = parse(text, { modern: true });
	return [ast.instance, ast.module]
		.filter((s) => s !== null && s !== undefined)
		.map((s, i) => {
			const content = (s as unknown as { content: { start: number; end: number } }).content;
			return ts.createSourceFile(
				`${file}#${i}.ts`,
				text.slice(content.start, content.end),
				ts.ScriptTarget.Latest,
				true
			);
		});
}

function nodesOf(root: ts.Node): ts.Node[] {
	const out: ts.Node[] = [];
	const visit = (n: ts.Node) => {
		out.push(n);
		n.forEachChild(visit);
	};
	visit(root);
	return out;
}
const calls = (root: ts.Node) => nodesOf(root).filter(ts.isCallExpression);
const callee = (c: ts.CallExpression) => c.expression.getText();
const code = files.map((f) => ({ file: f, units: scriptsOf(f) }));
const unwrap = (e: ts.Expression): ts.Expression =>
	ts.isParenthesizedExpression(e) ||
	ts.isAsExpression(e) ||
	ts.isSatisfiesExpression(e) ||
	ts.isNonNullExpression(e)
		? unwrap(e.expression)
		: e;
const isServiceModule = (file: string, spec: string) =>
	(spec.startsWith('.')
		? join(dirname(file), spec).split('\\').join('/')
		: spec.replace(/^(#lib|\$lib)\//, 'src/lib/')
	).startsWith(SERVICES);

describe('інваріанти SVELTE-CORE по джерелах', () => {
	it('перевірка жива: джерела знайдено', () => {
		expect(code.length).toBeGreaterThan(0);
	});

	it('контекст — лише через аксесор: без рядкового ключа й без getContext у компоненті (§ 3.3)', () => {
		const CONTEXT_API = new Set(['getContext', 'setContext', 'hasContext']);
		const bad: string[] = [];
		for (const { file, units } of code) {
			const all = units.flatMap((u) => nodesOf(u));
			const api = new Map<string, string>();
			for (const d of all.filter(ts.isImportDeclaration)) {
				if (!ts.isStringLiteral(d.moduleSpecifier) || d.moduleSpecifier.text !== 'svelte') continue;
				const bindings = d.importClause?.namedBindings;
				if (bindings && ts.isNamespaceImport(bindings))
					for (const name of CONTEXT_API) api.set(`${bindings.name.text}.${name}`, name);
				if (bindings && ts.isNamedImports(bindings))
					for (const s of bindings.elements)
						if (CONTEXT_API.has((s.propertyName ?? s.name).text))
							api.set(s.name.text, (s.propertyName ?? s.name).text);
			}
			const values = new Map<string, ts.Expression>();
			for (const n of all) {
				if (!ts.isVariableDeclaration(n) || !ts.isIdentifier(n.name) || !n.initializer) continue;
				const init = unwrap(n.initializer);
				values.set(n.name.text, init);
				if (ts.isObjectLiteralExpression(init))
					for (const p of init.properties)
						if (
							ts.isPropertyAssignment(p) &&
							(ts.isIdentifier(p.name) || ts.isStringLiteral(p.name))
						)
							values.set(`${n.name.text}.${p.name.text}`, p.initializer);
			}
			const isString = (e: ts.Expression | undefined, depth = 0): boolean => {
				if (!e || depth > 5) return false;
				const u = unwrap(e);
				if (ts.isStringLiteralLike(u) || ts.isTemplateExpression(u)) return true;
				if (ts.isBinaryExpression(u) && u.operatorToken.kind === ts.SyntaxKind.PlusToken)
					return isString(u.left, depth) || isString(u.right, depth);
				const name =
					ts.isElementAccessExpression(u) && ts.isStringLiteralLike(u.argumentExpression)
						? `${u.expression.getText()}.${u.argumentExpression.text}`
						: u.getText();
				return (
					(ts.isIdentifier(u) ||
						ts.isPropertyAccessExpression(u) ||
						ts.isElementAccessExpression(u)) &&
					isString(values.get(name), depth + 1)
				);
			};
			for (const c of all.filter(ts.isCallExpression)) {
				const name = api.get(callee(c));
				if (!name) continue;
				if (isString(c.arguments[0])) bad.push(`${file}: ${name} з рядковим ключем`);
				if (name === 'getContext' && file.endsWith('.svelte'))
					bad.push(`${file}: getContext у компоненті — лише аксесор`);
			}
		}
		expect(bad, bad.join('\n')).toEqual([]);
	});

	it('проксі $state не йде в structuredClone / postMessage / goto зі state / history.pushState без $state.snapshot (§ 1.6)', () => {
		const bad: string[] = [];
		for (const { file, units } of code)
			for (const unit of units) {
				const all = nodesOf(unit);
				const isStateCall = (e: ts.Expression | undefined) =>
					!!e && ts.isCallExpression(e) && callee(e) === '$state';
				const proxies = new Set<string>();
				for (const n of all) {
					if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && isStateCall(n.initializer))
						proxies.add(n.name.text);
					if (
						ts.isPropertyDeclaration(n) &&
						(ts.isIdentifier(n.name) || ts.isPrivateIdentifier(n.name)) &&
						isStateCall(n.initializer)
					)
						proxies.add(`this.${n.name.text}`);
					if (
						ts.isBinaryExpression(n) &&
						n.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
						isStateCall(n.right) &&
						/^this\.#?\w+$/.test(n.left.getText())
					)
						proxies.add(n.left.getText());
				}
				if (proxies.size === 0) continue;
				const isProxy = (text: string) =>
					[...proxies].some(
						(p) => text === p || (text.startsWith(p) && /^(\.|\[|\?\.)/.test(text.slice(p.length)))
					);
				const stateOption = (options: ts.Expression | undefined): ts.Expression | undefined => {
					if (!options || !ts.isObjectLiteralExpression(options)) return undefined;
					const property = options.properties.find((p) => p.name?.getText() === 'state');
					if (!property) return undefined;
					if (ts.isPropertyAssignment(property)) return property.initializer;
					return ts.isShorthandPropertyAssignment(property) ? property.name : undefined;
				};
				for (const c of all.filter(ts.isCallExpression)) {
					const name = callee(c);
					const arg =
						name === 'structuredClone' || /\.postMessage$/.test(name)
							? c.arguments[0]
							: /(^|\.)(pushState|replaceState)$/.test(name)
								? c.arguments[name.includes('history') ? 0 : 1]
								: name === 'goto'
									? stateOption(c.arguments[1])
									: undefined;
					if (arg && isProxy(arg.getText()))
						bad.push(`${file}: ${name}(${arg.getText()}) — потрібен $state.snapshot`);
				}
			}
		expect(bad, bad.join('\n')).toEqual([]);
	});

	it('запит у $effect / $derived несе signal: fetch і виклик сервісу, результат якого чекають (§ 2.2.1)', () => {
		const bad: string[] = [];
		const RUNES = /^\$(effect(\.pre)?|derived(\.by)?)$/;
		const REQUEST =
			/^(?:fetch|load|get|query|search|list|find|read|request|send|post|put|save|create|update|delete|remove|upload|download|refresh|sync)(?=[A-Z0-9_]|$)/;
		for (const { file, units } of code) {
			const all = units.flatMap((u) => nodesOf(u));
			const services = new Set<string>();
			const abort = new Set<string>();
			for (const d of all.filter(ts.isImportDeclaration)) {
				if (!ts.isStringLiteral(d.moduleSpecifier) || d.importClause?.isTypeOnly) continue;
				const clause = d.importClause;
				const bindings = clause?.namedBindings;
				if (d.moduleSpecifier.text === 'svelte' && bindings && ts.isNamedImports(bindings))
					for (const s of bindings.elements)
						if ((s.propertyName ?? s.name).text === 'getAbortSignal') abort.add(s.name.text);
				if (!isServiceModule(file, d.moduleSpecifier.text)) continue;
				if (clause?.name) services.add(clause.name.text);
				if (bindings && ts.isNamespaceImport(bindings)) services.add(bindings.name.text);
				if (bindings && ts.isNamedImports(bindings))
					for (const s of bindings.elements) if (!s.isTypeOnly) services.add(s.name.text);
			}
			const isAbortCall = (n: ts.Node) => ts.isCallExpression(n) && abort.has(callee(n));
			const signals = new Set(
				all
					.filter(ts.isVariableDeclaration)
					.flatMap((d) =>
						ts.isIdentifier(d.name) && d.initializer && isAbortCall(unwrap(d.initializer))
							? [d.name.text]
							: []
					)
			);
			const carriesSignal = (a: ts.Expression) => {
				const u = unwrap(a);
				if (isAbortCall(u)) return true;
				if (ts.isIdentifier(u)) return signals.has(u.text) || /signal$/i.test(u.text);
				if (ts.isPropertyAccessExpression(u)) return /signal$/i.test(u.name.text);
				return (
					ts.isObjectLiteralExpression(u) &&
					u.properties.some((p) => p.name?.getText() === 'signal')
				);
			};
			const rootOf = (e: ts.Expression): string | null =>
				ts.isIdentifier(e)
					? e.text
					: ts.isPropertyAccessExpression(e)
						? rootOf(e.expression)
						: null;
			const awaited = (c: ts.CallExpression) => {
				const p = c.parent;
				if (
					ts.isPropertyAccessExpression(p) &&
					p.expression === c &&
					/^(?:then|catch|finally)$/.test(p.name.text)
				)
					return true;
				for (let n: ts.Node = c.parent; !ts.isSourceFile(n) && !ts.isFunctionLike(n); n = n.parent)
					if (ts.isAwaitExpression(n)) return true;
				return false;
			};
			for (const rune of units.flatMap(calls).filter((c) => RUNES.test(callee(c))))
				for (const c of calls(rune)) {
					if (callee(c) === 'fetch') {
						const options = c.arguments[1];
						if (
							!options ||
							!ts.isObjectLiteralExpression(options) ||
							!options.properties.some((p) => p.name?.getText() === 'signal')
						)
							bad.push(`${file}: fetch у ${callee(rune)} без signal: getAbortSignal()`);
						continue;
					}
					const root = rootOf(c.expression);
					const name = ts.isPropertyAccessExpression(c.expression)
						? c.expression.name.text
						: callee(c);
					if (
						root !== null &&
						services.has(root) &&
						REQUEST.test(name) &&
						awaited(c) &&
						!c.arguments.some(carriesSignal)
					)
						bad.push(`${file}: ${callee(c)}() у ${callee(rune)} без getAbortSignal() аргументом`);
				}
		}
		expect(bad, bad.join('\n')).toEqual([]);
	});

	it('SDK — лише за адаптером: компонент, контролер і сторінка його не імпортують (§ 3.6)', () => {
		const SDK =
			/^(?:@?firebase|@supabase|@sentry|@?stripe|@tauri-apps|@anthropic-ai|@google\/genai|openai|axios)(?:\/|$)/;
		const LAYER = /^src\/(?:routes\/.*\.svelte|lib\/(?:components|controllers)\/.*)$/;
		const bad = code
			.filter((c) => LAYER.test(c.file))
			.flatMap(({ file, units }) =>
				units
					.flatMap((u) => nodesOf(u))
					.map((n) => {
						if (ts.isImportDeclaration(n) && !n.importClause?.isTypeOnly) return n.moduleSpecifier;
						return ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword
							? n.arguments[0]
							: undefined;
					})
					.filter((spec) => !!spec && ts.isStringLiteralLike(spec) && SDK.test(spec.text))
					.map((spec) => `${file}: ${spec?.getText()} — через адаптер у ${SERVICES}`)
			);
		expect(bad, bad.join('\n')).toEqual([]);
	});

	it('слухач, спостерігач і таймер знімаються в тому ж модулі (§ 2.2.2)', () => {
		const removesItself = (c: ts.CallExpression) => {
			const options = c.arguments[2];
			return (
				!!options &&
				ts.isObjectLiteralExpression(options) &&
				options.properties.some((p) => {
					const name = p.name?.getText();
					return (
						name === 'signal' ||
						(name === 'once' &&
							ts.isPropertyAssignment(p) &&
							p.initializer.kind === ts.SyntaxKind.TrueKeyword)
					);
				})
			);
		};
		const PAIRS: Array<{ add: RegExp; remove: RegExp; what: string; options: boolean }> = [
			{
				add: /(?:^|\.)addEventListener$/,
				remove: /(?:^|\.)removeEventListener$/,
				what: 'addEventListener без removeEventListener',
				options: true
			},
			{
				add: /\.observe$/,
				remove: /\.(disconnect|unobserve)$/,
				what: 'observe() без disconnect()/unobserve()',
				options: false
			},
			{
				add: /^(?:(?:window|globalThis|self)\.)?setInterval$/,
				remove: /^(?:(?:window|globalThis|self)\.)?clearInterval$/,
				what: 'setInterval без clearInterval',
				options: false
			}
		];
		const bad: string[] = [];
		for (const { file, units } of code) {
			const all = units.flatMap(calls);
			for (const { add, remove, what, options } of PAIRS) {
				const unpaired = all.filter((c) => add.test(callee(c)) && !(options && removesItself(c)));
				if (unpaired.length > 0 && !all.some((c) => remove.test(callee(c))))
					bad.push(`${file}: ${what}`);
			}
		}
		expect(bad, bad.join('\n')).toEqual([]);
	});

	it('кожну підписку сервісу хтось викликає поза сервісним шаром (§ 3.2.1)', () => {
		const SUBSCRIPTION = /^(subscribe\w*|listen\w*|start\w*|init)$/;
		const services = code.filter((c) => c.file.startsWith(SERVICES));
		expect(
			services.length,
			`у ${SERVICES} немає жодного модуля — перевірка дивиться не туди`
		).toBeGreaterThan(0);
		const functionName = (n: ts.Node): string | undefined => {
			if (
				(ts.isMethodDeclaration(n) || ts.isFunctionDeclaration(n)) &&
				n.name &&
				ts.isIdentifier(n.name)
			)
				return n.name.text;
			const holder =
				ts.isVariableDeclaration(n) || ts.isPropertyDeclaration(n) || ts.isPropertyAssignment(n)
					? n
					: null;
			const init = holder?.initializer;
			if (
				holder &&
				init &&
				(ts.isArrowFunction(init) || ts.isFunctionExpression(init)) &&
				ts.isIdentifier(holder.name)
			)
				return holder.name.text;
			return undefined;
		};
		const nameOf = (c: ts.CallExpression) =>
			ts.isPropertyAccessExpression(c.expression) ? c.expression.name.text : c.expression.getText();
		const declared = new Map<string, string>();
		const inside = new Map<string, Set<string>>();
		for (const { file, units } of services)
			for (const n of units.flatMap((u) => nodesOf(u))) {
				const name = functionName(n);
				if (!name) continue;
				if (SUBSCRIPTION.test(name)) declared.set(name, file);
				const set = inside.get(name) ?? new Set<string>();
				for (const c of calls(n)) set.add(nameOf(c));
				inside.set(name, set);
			}
		const reached = new Set(
			code
				.filter((c) => !c.file.startsWith(SERVICES))
				.flatMap((c) => c.units.flatMap(calls))
				.map(nameOf)
		);
		for (const queue = [...reached]; queue.length > 0;)
			for (const next of inside.get(queue.pop() ?? '') ?? [])
				if (!reached.has(next)) {
					reached.add(next);
					queue.push(next);
				}
		const unwired = [...declared]
			.filter(([name]) => !reached.has(name))
			.map(
				([name, file]) =>
					`${file}: ${name}() ніхто не викликає поза сервісами, ні прямо, ні через інший сервіс`
			);
		expect(unwired, unwired.join('\n')).toEqual([]);
	});
});
