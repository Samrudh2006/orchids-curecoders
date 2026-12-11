import React, { useState } from 'react';

const apiDocs = [
  {
    id: 'clinicaltrials',
    name: 'ClinicalTrials.gov API v2',
    baseUrl: 'https://clinicaltrials.gov/api/v2',
    description: 'Official US National Library of Medicine registry. The Clinical Trials agent calls it directly and returns the studies it finds, nothing generated.',
    docsUrl: 'https://clinicaltrials.gov/data-api/api',
    endpoints: [
      {
        method: 'GET',
        path: '/studies',
        description: 'Search registered studies by free-text term',
        params: [
          { name: 'query.term', type: 'string', required: true, example: 'semaglutide' },
          { name: 'pageSize', type: 'number', required: false, example: 5 },
        ],
        response: `{
  "studies": [
    {
      "protocolSection": {
        "identificationModule": { "nctId": "<NCT id>", "briefTitle": "<title>" },
        "statusModule": { "overallStatus": "<status>" },
        "sponsorCollaboratorsModule": { "leadSponsor": { "name": "<sponsor>" } },
        "designModule": { "phases": ["<phase>"] }
      }
    }
  ]
}`,
      },
    ],
  },
  {
    id: 'status',
    name: 'CureCoders Status API',
    baseUrl: '/api',
    description: 'Checks the services this deployment depends on and reports measured response time for each. Shown live on the Architecture page.',
    docsUrl: '',
    endpoints: [
      {
        method: 'GET',
        path: '/status',
        description: 'Measure reachability and latency of each connected service',
        params: [],
        response: `{
  "checkedAt": "<ISO timestamp>",
  "services": [
    { "name": "<service>", "status": "operational | degraded | unreachable | not configured", "latencyMs": <number or null> }
  ]
}`,
      },
    ],
  },
  {
    id: 'agentdata',
    name: 'CureCoders Agent Data API',
    baseUrl: '/api',
    description: 'Runs one worker agent for a prompt. Agents with no connected data source return an empty result rather than invented data.',
    docsUrl: '',
    endpoints: [
      {
        method: 'POST',
        path: '/agent-data',
        description: 'Run a single worker agent',
        params: [
          { name: 'agentName', type: 'string', required: true, example: 'clinical_trials' },
          { name: 'prompt', type: 'string', required: true, example: 'semaglutide obesity' },
        ],
        response: `{
  "trials": [
    { "id": "<NCT id>", "title": "<title>", "phase": "<phase>", "status": "<status>", "sponsor": "<sponsor>", "summary": "<text>" }
  ]
}`,
      },
    ],
  },
];

const MockAPIs: React.FC = () => {
  const [selectedApi, setSelectedApi] = useState(apiDocs[0]);
  const [copiedEndpoint, setCopiedEndpoint] = useState<string | null>(null);

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedEndpoint(id);
    setTimeout(() => setCopiedEndpoint(null), 2000);
  };

  return (
    <div className="bg-gradient-to-br from-slate-50 via-blue-50 to-cyan-50 dark:from-slate-900 dark:via-slate-800 dark:to-cyan-900 py-14 lg:py-24">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center mb-12">
          <h1 className="font-display text-4xl sm:text-5xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-primary-dark via-blue-600 to-purple-600">
            Data Source APIs
          </h1>
          <p className="mt-4 text-lg text-slate-600 dark:text-slate-300 max-w-3xl mx-auto">
            The sources and endpoints this platform actually calls, with the shape of each response.
          </p>
        </div>

        <div className="grid lg:grid-cols-4 gap-6">
          <div className="lg:col-span-1 min-w-0">
            <div className="bg-white dark:bg-slate-800/50 rounded-xl shadow-lg p-4 sticky top-24">
              <h2 className="font-bold text-slate-800 dark:text-white mb-4">Data Sources</h2>
              <nav className="space-y-2">
                {apiDocs.map((api) => (
                  <button
                    key={api.id}
                    onClick={() => setSelectedApi(api)}
                    className={`w-full text-left px-4 py-3 rounded-lg transition-colors ${
                      selectedApi.id === api.id
                        ? 'bg-primary text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    <span className="font-medium">{api.name}</span>
                    <span className={`block text-xs ${selectedApi.id === api.id ? 'text-white' : 'text-slate-500 dark:text-slate-400'}`}>
                      {api.endpoints.length} endpoint{api.endpoints.length > 1 ? 's' : ''}
                    </span>
                  </button>
                ))}
              </nav>
            </div>
          </div>

          <div className="lg:col-span-3 min-w-0 space-y-6">
            <div className="bg-white dark:bg-slate-800/50 rounded-xl shadow-lg p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-2xl font-bold text-slate-800 dark:text-white">{selectedApi.name}</h2>
                <span className="px-3 py-1 text-xs font-semibold bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300 rounded-full">
                  Live
                </span>
              </div>
              <p className="text-slate-600 dark:text-slate-300 mb-4">{selectedApi.description}</p>
              <div className="flex flex-wrap items-baseline gap-2 p-3 bg-slate-100 dark:bg-slate-900 rounded-lg font-mono text-sm">
                <span className="shrink-0 text-slate-600 dark:text-slate-400">Base URL:</span>
                <span className="min-w-0 break-all text-primary dark:text-primary-light">{selectedApi.baseUrl}</span>
              </div>
              {selectedApi.docsUrl && (
                <a href={selectedApi.docsUrl} target="_blank" rel="noopener noreferrer" className="inline-block mt-3 text-sm text-primary dark:text-primary-light hover:underline">
                  Official documentation
                </a>
              )}
            </div>

            {selectedApi.endpoints.map((endpoint, idx) => (
              <div key={idx} className="bg-white dark:bg-slate-800/50 rounded-xl shadow-lg overflow-hidden">
                <div className="p-6 border-b border-slate-200 dark:border-slate-700">
                  <div className="flex items-center gap-3 mb-3">
                    <span className={`px-3 py-1 text-xs font-bold rounded ${
                      endpoint.method === 'GET' 
                        ? 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-300'
                        : 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300'
                    }`}>
                      {endpoint.method}
                    </span>
                    <code className="text-slate-800 dark:text-slate-200 font-mono">{endpoint.path}</code>
                    <button
                      onClick={() => copyToClipboard(`${selectedApi.baseUrl.startsWith('/') ? window.location.origin : ''}${selectedApi.baseUrl}${endpoint.path}`, `${idx}`)}
                      className="ml-auto text-xs text-primary dark:text-primary-light hover:underline"
                    >
                      {copiedEndpoint === `${idx}` ? 'Copied!' : 'Copy URL'}
                    </button>
                  </div>
                  <p className="text-sm text-slate-600 dark:text-slate-300">{endpoint.description}</p>
                </div>

                <div className="p-6 bg-slate-50 dark:bg-slate-900/50">
                  <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-300 mb-3">Parameters</h3>
                  <div
                    className="overflow-x-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    tabIndex={0}
                    role="region"
                    aria-label="Endpoint parameters"
                  >
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-slate-500 dark:text-slate-400">
                        <th className="pb-2">Name</th>
                        <th className="pb-2">Type</th>
                        <th className="pb-2">Required</th>
                        <th className="pb-2">Example</th>
                      </tr>
                    </thead>
                    <tbody>
                      {endpoint.params.map((param, pIdx) => (
                        <tr key={pIdx} className="border-t border-slate-200 dark:border-slate-700">
                          <td className="py-2 font-mono text-primary dark:text-primary-light">{param.name}</td>
                          <td className="py-2 text-slate-600 dark:text-slate-300">{param.type}</td>
                          <td className="py-2">
                            <span className={`px-2 py-0.5 text-xs rounded ${
                              param.required 
                                ? 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-300'
                                : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                            }`}>
                              {param.required ? 'Required' : 'Optional'}
                            </span>
                          </td>
                          <td className="py-2 font-mono text-xs text-slate-500 dark:text-slate-400">{param.example}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </div>
                </div>

                <div className="p-6">
                  <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-300 mb-3">Response shape</h3>
                  <pre tabIndex={0} aria-label="Example response shape" className="p-4 bg-slate-900 text-green-400 rounded-lg overflow-x-auto text-xs font-mono">
                    {endpoint.response}
                  </pre>
                </div>
              </div>
            ))}
          </div>
        </div>

      </div>
    </div>
  );
};

export default MockAPIs;
