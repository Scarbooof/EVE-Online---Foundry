import test from 'node:test'
import assert from 'node:assert/strict'
import { ESLint } from 'eslint'

test('All JSX components resolve, including icons on inactive tabs',async()=>{
 const lint=new ESLint({overrideConfig:{rules:{'react/jsx-no-undef':'error'}}})
 const results=await lint.lintFiles(['app/**/*.jsx'])
 const failures=results.flatMap(file=>file.messages.filter(m=>m.fatal||m.ruleId==='react/jsx-no-undef').map(m=>file.filePath+' line '+m.line+' '+m.message))
 assert.deepEqual(failures,[])
})
