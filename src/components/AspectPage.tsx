import { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { AnalyzedDocument, CustomAspectDef } from '../types/farsiInsight';

interface AspectPageProps {
  documents: AnalyzedDocument[];
  customAspects: CustomAspectDef[];
  onUpdateAspects: (next: CustomAspectDef[]) => void;
}

export function AspectPage({ documents, customAspects, onUpdateAspects }: AspectPageProps) {
  const [selectedAspect, setSelectedAspect] = useState<string>('all');
  const [newName, setNewName] = useState('');
  const [newGroup, setNewGroup] = useState('');
  const [newKeywords, setNewKeywords] = useState('');

  const aspectStats = useMemo(() => {
    const map = new Map<
      string,
      { group: string; pos: number; neg: number; mix: number; neu: number; total: number }
    >();
    for (const d of documents) {
      if (d.isInvalid || d.isDuplicate) continue;
      for (const a of d.aspects) {
        const cur = map.get(a.aspect) || { group: a.group, pos: 0, neg: 0, mix: 0, neu: 0, total: 0 };
        cur.total++;
        if (a.sentiment === 'مثبت') cur.pos++;
        else if (a.sentiment === 'منفی') cur.neg++;
        else if (a.sentiment === 'ترکیبی') cur.mix++;
        else cur.neu++;
        map.set(a.aspect, cur);
      }
    }
    return Array.from(map.entries())
      .map(([aspect, v]) => ({
        aspect,
        ...v,
        netScore: v.total > 0 ? Math.round(((v.pos - v.neg) / v.total) * 100) : 0,
      }))
      .sort((a, b) => b.total - a.total);
  }, [documents]);

  const filteredDocs = useMemo(() => {
    return documents.filter((d) => {
      if (d.isInvalid || d.aspects.length === 0) return false;
      if (selectedAspect === 'all') return true;
      return d.aspects.some((a) => a.aspect === selectedAspect);
    });
  }, [documents, selectedAspect]);

  const handleAddAspect = () => {
    const kws = newKeywords
      .split(/[،,]/)
      .map((k) => k.trim())
      .filter(Boolean);
    if (!newName.trim() || kws.length === 0) return;

    onUpdateAspects([
      ...customAspects,
      {
        id: `asp_custom_${Date.now()}`,
        name: newName.trim(),
        group: newGroup.trim() || 'سفارشی',
        keywords: kws,
      },
    ]);
    setNewName('');
    setNewGroup('');
    setNewKeywords('');
  };

  return (
    <div className="space-y-6">
      {/* Aspect Summary Table */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            تحلیل احساسات مبتنی بر جنبه (ABSA)
          </h2>
          {selectedAspect !== 'all' && (
            <button
              type="button"
              onClick={() => setSelectedAspect('all')}
              className="text-xs text-blue-700 hover:underline"
            >
              نمایش همه جنبه‌ها
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-right">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2.5 font-medium">جنبه</th>
                <th className="py-2.5 font-medium">گروه</th>
                <th className="py-2.5 font-medium">فراوانی</th>
                <th className="py-2.5 font-medium text-emerald-700">مثبت</th>
                <th className="py-2.5 font-medium text-rose-700">منفی</th>
                <th className="py-2.5 font-medium">امتیاز خالص</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {aspectStats.map((row) => (
                <tr
                  key={row.aspect}
                  onClick={() => setSelectedAspect(row.aspect === selectedAspect ? 'all' : row.aspect)}
                  className={`cursor-pointer transition-colors ${
                    selectedAspect === row.aspect ? 'bg-blue-50/50' : 'hover:bg-slate-50'
                  }`}
                >
                  <td className="py-2.5 font-semibold text-slate-900">{row.aspect}</td>
                  <td className="py-2.5 text-slate-500">{row.group}</td>
                  <td className="py-2.5 font-mono-num text-slate-700">{row.total}</td>
                  <td className="py-2.5 font-mono-num text-emerald-700">{row.pos}</td>
                  <td className="py-2.5 font-mono-num text-rose-700">{row.neg}</td>
                  <td
                    className={`py-2.5 font-mono-num font-semibold ${
                      row.netScore >= 0 ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {row.netScore > 0 ? `+${row.netScore}` : row.netScore}٪
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Custom Aspect */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h3 className="text-sm font-semibold text-slate-900">تعریف جنبه سفارشی جدید</h3>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="نام جنبه (مثلاً گارانتی)"
            className="p-2 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
          />
          <input
            type="text"
            value={newGroup}
            onChange={(e) => setNewGroup(e.target.value)}
            placeholder="گروه (مثلاً خدمات پس از فروش)"
            className="p-2 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
          />
          <input
            type="text"
            value={newKeywords}
            onChange={(e) => setNewKeywords(e.target.value)}
            placeholder="کلیدواژه‌ها با ویرگول: گارانتی، ضمانت، تعویض"
            className="p-2 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
          />
          <button
            type="button"
            onClick={handleAddAspect}
            className="px-4 py-2 bg-blue-800 hover:bg-blue-900 text-white rounded-lg font-medium flex items-center justify-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>افزودن و بازتحلیل</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-2 pt-2">
          {customAspects.map((a) => (
            <div
              key={a.id}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs flex items-center gap-2"
            >
              <span className="font-medium text-slate-800">{a.name}</span>
              <span className="text-slate-400">({a.keywords.slice(0, 3).join('، ')})</span>
              {a.id.startsWith('asp_custom_') && (
                <button
                  type="button"
                  onClick={() => onUpdateAspects(customAspects.filter((x) => x.id !== a.id))}
                  className="text-rose-600 hover:text-rose-800"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Verbatim Clause Snippets */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        <h3 className="text-sm font-semibold text-slate-900">
          بندهای استخراج‌شده ({filteredDocs.length} سند)
        </h3>
        <div className="divide-y divide-slate-100">
          {filteredDocs.map((doc) => (
            <div key={doc.id} className="py-3 space-y-1.5">
              <p className="text-sm text-slate-800">{doc.originalText}</p>
              <div className="flex flex-wrap gap-3 text-xs">
                {doc.aspects.map((a, idx) => (
                  <span
                    key={idx}
                    className={
                      a.sentiment === 'مثبت'
                        ? 'text-emerald-700 font-medium'
                        : a.sentiment === 'منفی'
                          ? 'text-rose-700 font-medium'
                          : 'text-amber-700 font-medium'
                    }
                  >
                    {a.aspect}: {a.sentiment} ({Math.round(a.confidence * 100)}٪)
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
