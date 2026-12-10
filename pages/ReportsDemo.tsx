import React from 'react';
import { Link } from 'react-router-dom';

const formats = [
  {
    name: 'PDF report',
    detail: 'A written report of the agent findings for your question: market, patents, trials, web signals and a summary.',
    tone: 'from-red-600 to-red-700',
  },
  {
    name: 'Excel workbook',
    detail: 'The structured results from each agent as sheets, so you can sort, filter and reuse the data.',
    tone: 'from-green-600 to-green-700',
  },
  {
    name: 'PowerPoint deck',
    detail: 'A short slide deck of the key findings from the same run, ready to present or edit.',
    tone: 'from-orange-500 to-orange-600',
  },
];

// Reports are built from a real research run, so this page explains the flow
// instead of offering pre-made files.
const ReportsDemo: React.FC = () => (
  <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-900 py-12">
    <div className="container mx-auto px-4 sm:px-6 lg:px-8 max-w-5xl">
      <div className="text-center mb-12">
        <h1 className="font-display text-4xl sm:text-5xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-primary-light via-blue-400 to-purple-400 pb-1">
          Reports
        </h1>
        <p className="mt-4 text-lg text-slate-300 max-w-3xl mx-auto">
          Every report is built from your own research run. Ask a question, let the agents finish, then export the result.
        </p>
      </div>

      <div className="grid lg:grid-cols-3 gap-6 mb-10">
        {formats.map((f) => (
          <div key={f.name} className="bg-slate-800/50 rounded-2xl border border-slate-700 overflow-hidden">
            <div className={`bg-gradient-to-r ${f.tone} p-5`}>
              <h2 className="text-xl font-bold text-white">{f.name}</h2>
            </div>
            <p className="p-5 text-sm text-slate-300">{f.detail}</p>
          </div>
        ))}
      </div>

      <ol className="max-w-2xl mx-auto space-y-3 text-slate-300 mb-10 list-decimal list-inside">
        <li>Type a question on the home page and run it.</li>
        <li>Wait for the agents to return their results.</li>
        <li>Use the PDF, Excel or PowerPoint export options in the results area.</li>
      </ol>

      <div className="text-center">
        <Link to="/" className="inline-block px-6 py-3 rounded-xl bg-gradient-to-r from-primary to-blue-600 text-white font-semibold hover:opacity-90 transition">
          Start a research query
        </Link>
      </div>
    </div>
  </div>
);

export default ReportsDemo;
