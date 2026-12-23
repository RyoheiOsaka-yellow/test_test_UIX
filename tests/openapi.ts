import { readFileSync } from 'node:fs'
import Ajv from 'ajv/dist/2020.js'

/** 公式の OpenAPI（https://api.typesafe.ai/openapi.json を保存したもの）で依頼・応答を検証する */
const spec = JSON.parse(readFileSync(new URL('./fixtures/typesafe-openapi.json', import.meta.url), 'utf8'))
const ajv = new Ajv.default({ strict: false, allErrors: true })
ajv.addSchema({ ...spec, $id: 'typesafe' })
const make = (name: string) => {
  const v = ajv.compile({ $ref: `typesafe#/components/schemas/${name}` })
  return (x: unknown): string[] => (v(x) ? [] : (v.errors ?? []).map((e) => `${e.instancePath} ${e.message}`))
}
export const requestErrors = make('SystemOneRequest')
export const responseErrors = make('SystemOneResponse')
