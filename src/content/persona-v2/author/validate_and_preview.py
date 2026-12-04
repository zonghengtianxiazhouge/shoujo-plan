#!/usr/bin/env python3
"""Author-data validation and *static* illustration only. NOT the production compiler or evolution engine."""
import copy, datetime, json, re, hashlib
from pathlib import Path
from jsonschema import Draft202012Validator
ROOT=Path(__file__).resolve().parent

def load(path): return json.loads((ROOT/path).read_text(encoding='utf-8'))
def check(schema_name,data):
    schema=load('schemas/'+schema_name)
    Draft202012Validator.check_schema(schema)
    Draft202012Validator(schema).validate(data)

def validate(card,corpus):
    check('persona-card.schema.json',card)
    sources=[s['id'] for s in card['sources']]
    assert len(set(sources))==len(sources), 'duplicate source IDs'
    m=card['modules']; datetime.date(2000,*m['identity']['birthday'])
    refs=[m['identity']['source_refs']]
    ids=[]
    entries=[]
    for _,mod in m.items():
        for section in ('entries','anchors','opening_anchors'):
            for e in mod.get(section,[]):
                ids.append(e['id']);refs.append(e['source_refs'])
                if section=='entries': entries.append(e)
    assert len(set(ids))==len(ids),'duplicate entry/anchor IDs'
    assert all(set(s)<=set(sources) for s in refs),'unknown source'
    assert all((ROOT/m['language'][k]).is_file() for k in ('corpus_ref','policy_ref'))
    for row in corpus:
        check('corpus-entry.schema.json',row)
        assert row['actor_id']==card['actor_id']
        assert row['source'] in sources
    assert len({r['id'] for r in corpus})==len(corpus)
    return entries

NAMES={'personality':'性格与气质','values':'价值观','selfConcept':'自我认知','beliefs':'个人信念','defense':'心理防御','preferences':'兴趣与生活习惯','language':'语言人格'}
def preview(c,corpus):
    """Only an author review projection at opening. No live knowledge or state is available here."""
    m=c['modules'];i=m['identity'];a=[]
    a += ['# 朝仓澪｜结构化人格卡 v2.0 · 开局静态编译预览', '',
          '> 仅用于作者审阅与格式校验，不是游戏实际请求。以开局可知的背景作为示意，未接入实时事实、记忆权限或世界状态；演示语料仍为未盲评草案。运行时必须由原引擎过滤并提供当前信息。','',
          '## 身份','',f"你是{i['name']}（{i['reading']}，{i['romanized']}），开局{i['age_at_start']}岁，{i['school_year_at_start']}，身高{i['height_cm_at_start']}厘米，生日{i['birthday'][0]}月{i['birthday'][1]}日。",*i['appearance'],*i['constitution_baseline'],'', '## 已知的基础经历','']
    a += [x['description']+'\n' for x in m['biography']['anchors'] if x['knowledge']=='known-at-start']
    for k in ('personality','values','selfConcept','beliefs','defense','preferences'):
        a += ['## '+NAMES[k],'']
        for e in m[k]['entries']:
            if e['status']!='active': continue
            b=e['content'];a+=['### '+b['label'],'',b['description'],'']
            for f,prefix in [('manifestations','可能表现'),('conditions','适用情境'),('exceptions','边界与例外')]:
                if b[f]: a+= [prefix+'：'+'；'.join(b[f]),'']
    a+=['## 开局关系背景','']+[r['description']+'\n' for r in m['relationships']['opening_anchors'] if r['knowledge']=='known-at-start']
    a+=['## 开局心理背景（仅开局有效）','']+m['psychology']['opening_context']+['','当前实际目标、关系、心理、注意力、需求、行动及允许的记忆由现有引擎在运行时提供；此预览不填造任何当前值。','', '## 语言人格','']
    for e in m['language']['entries']:
        if e['status']=='active':
            b=e['content'];a+=['### '+b['label'],'',b['description'],'']
            for f,prefix in [('manifestations','可能表现'),('conditions','适用情境'),('exceptions','边界与例外')]:
                if b[f]: a+= [prefix+'：'+'；'.join(b[f]),'']
    a+=['## 共用表达规范（不可由人格演化修改）','',(ROOT/m['language']['policy_ref']).read_text(encoding='utf-8').split('\n',2)[-1].strip(),'','## 示例对白（作者草案；非历史、非测试答案）','']
    for x in corpus:
        a += [f"**{x['context']}**", f"对方：{x['player']}" if x['player'] is not None else '（主动开口）', ('反例：' if x['kind']=='negative-candidate' else '澪：')+x['reply']]
        if 'why' in x: a+=['不建议：'+x['why']]
        a+=['']
    return '\n'.join(a)+'\n'

if __name__=='__main__':
    card=load('mio.persona.json'); corpus=[json.loads(line) for line in (ROOT/'mio-corpus.jsonl').read_text(encoding='utf-8').splitlines() if line.strip()]
    entries=validate(card,corpus)
    p=load('examples/evolution-proposal.demo.json');check('evolution-proposal.schema.json',p)
    assert p['timeline_id']=='DEMO-NOT-A-REAL-TIMELINE'
    assert all(x['ref'].startswith('DEMO-ONLY-') for x in p['evidence'])
    assert p['actor_id']==card['actor_id'] and p['expected_persona_revision']==card['revision']
    # This is a hypothetical *projection*, not approval, a runtime patch, or a save-file transaction.
    new=copy.deepcopy(card);op=p['operations'][0];target=next(e for e in new['modules'][op['module']]['entries'] if e['id']==op['entry_id'])
    assert target['evolution']['policy']!='protected' and target['evolution']['revision']==op['expected_entry_revision']
    old=copy.deepcopy(target['content']); target['content']=op['content'];target['evolution']['revision']+=1
    target['evolution']['evidence_refs']=[x['ref'] for x in p['evidence']];new['revision']+=1
    validate(new,corpus)
    restored=copy.deepcopy(new);restored['revision']=card['revision']; index=next(i for i,e in enumerate(restored['modules'][op['module']]['entries']) if e['id']==op['entry_id']); original=next(e for e in card['modules'][op['module']]['entries'] if e['id']==op['entry_id']);restored['modules'][op['module']]['entries'][index]=original
    assert restored==card,'other persona entries changed'
    before=preview(card,corpus);after=preview(new,corpus)
    assert old['description'] in before and old['description'] not in after and op['content']['description'] in after
    (ROOT/'mio.compiled-preview.md').write_text(before,encoding='utf-8')
    diff='''# 单条信念演化演示（非真实游戏记录）

以下是静态测试：假定证据已通过正式引擎审查后，展示局部变化。演示证据 ID 不得进入真实存档。实际运行仍需证据、冲突、权限、版本及原子结算验证。

- 人格档案 revision：1 → 2
- 模块：beliefs
- 条目：help-burden
- 其他条目、身份、历史、数值、示例与规范：未改变
- 旧描述未同时出现在新编译预览

## 变化之前

'''+old['label']+'\n\n'+old['description']+'\n\n## 假定审查通过后的变化\n\n'+op['content']['label']+'\n\n'+op['content']['description']+'\n'
    (ROOT/'examples/evolution-preview.demo.md').write_text(diff,encoding='utf-8')
    stats={'modules':len(card['modules']),'semantic_entries':len(entries),'history_anchors':len(card['modules']['biography']['anchors']),'relationship_anchors':len(card['modules']['relationships']['opening_anchors']),'positive_examples':sum(x['kind']=='positive-candidate' for x in corpus),'negative_examples':sum(x['kind']=='negative-candidate' for x in corpus),'compiled_preview_unicode_chars':len(before),'compiled_preview_chinese_chars':len(re.findall(r'[\u3400-\u9fff]',before)),'checks':['JSON Schema Draft 2020-12 (card, corpus entries, proposal)','unique semantic/anchor/source/corpus IDs and valid source references','valid birthday and existing local corpus/policy files','synthetic single-entry replacement: only the target entry and revision changed','old replaced description absent from new preview; new description present'],'runtime_integrated':False,'real_model_validated':False}
    (ROOT/'validation-report.json').write_text(json.dumps(stats,ensure_ascii=False,indent=2)+'\n',encoding='utf-8');print(json.dumps(stats,ensure_ascii=False,indent=2))
