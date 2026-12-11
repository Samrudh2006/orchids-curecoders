import { AgentName, AgentResultData } from "../types";
import { getApiUrl, getAuthHeaders } from "./apiConfig";

const BACKEND_URL = getApiUrl();

// Custom error for better feedback
class AgentError extends Error {
    suggestion?: string;
    constructor(message: string, suggestion?: string) {
        super(message);
        this.name = 'AgentError';
        this.suggestion = suggestion;
    }
}

// In-memory chat history representation
interface ChatPart {
    text: string;
}
interface ChatMessageObj {
    role: 'user' | 'model';
    parts: ChatPart[];
}

let chatHistory: ChatMessageObj[] = [];

export const decomposePrompt = async (prompt: string, fileUploaded: boolean): Promise<AgentName[]> => {
    try {
        const response = await fetch(`${BACKEND_URL}/api/decompose`, {
            method: 'POST',
            headers: { 
                'Content-Type': 'application/json',
                ...getAuthHeaders()
            },
            body: JSON.stringify({ prompt, fileUploaded })
        });
        
        if (!response.ok) {
            throw new Error(`Decomposition server responded with status: ${response.status}`);
        }

        const data = await response.json();
        
        // Map backend names ('market_data', 'patents', etc.) to frontend AgentName enum
        const agentsList = (data.agents || []).map((name: string) => {
            switch (name) {
                case 'market_data': return AgentName.MARKET_DATA;
                case 'patents': return AgentName.PATENTS;
                case 'clinical_trials': return AgentName.CLINICAL;
                case 'web_signals': return AgentName.WEB;
                case 'exim_sourcing': return AgentName.EXIM;
                case 'internal_documents': return AgentName.INTERNAL;
                default: return name;
            }
        }) as AgentName[];

        return agentsList.length > 0 ? agentsList : [AgentName.MARKET_DATA, AgentName.PATENTS, AgentName.CLINICAL, AgentName.WEB];
    } catch (error) {
        console.error("Error in decomposePrompt, using fallback agents:", error);
        return [AgentName.MARKET_DATA, AgentName.PATENTS, AgentName.CLINICAL, AgentName.WEB];
    }
};

export const generateAgentData = async (agentName: AgentName, prompt: string, fileContext?: string): Promise<AgentResultData> => {
    try {
        // Map AgentName enum to backend names
        let backendName = agentName as string;
        if (agentName === AgentName.MARKET_DATA) backendName = 'market_data';
        else if (agentName === AgentName.PATENTS) backendName = 'patents';
        else if (agentName === AgentName.CLINICAL) backendName = 'clinical_trials';
        else if (agentName === AgentName.WEB) backendName = 'web_signals';
        else if (agentName === AgentName.EXIM) backendName = 'exim_sourcing';
        else if (agentName === AgentName.INTERNAL) backendName = 'internal_documents';

        const response = await fetch(`${BACKEND_URL}/api/agent-data`, {
            method: 'POST',
            headers: { 
                'Content-Type': 'application/json',
                ...getAuthHeaders()
            },
            body: JSON.stringify({ agentName: backendName, prompt, fileContext })
        });

        if (!response.ok) {
            throw new Error(`Agent server responded with status: ${response.status}`);
        }

        const data = await response.json();
        
        // Make sure returning structure wraps properly inside [agentName] key
        if (data[agentName]) return data;
        return { [agentName]: data };
    } catch (error) {
        console.error(`Error in generateAgentData for ${agentName}:`, error);
        throw error;
    }
};

export const synthesizeResults = async (
    results: AgentResultData[],
    prompt: string,
): Promise<{ synthesis: string; voiceSummary: string; degraded: boolean }> => {
    try {
        const response = await fetch(`${BACKEND_URL}/api/synthesize`, {
            method: 'POST',
            headers: { 
                'Content-Type': 'application/json',
                ...getAuthHeaders()
            },
            body: JSON.stringify({ results, prompt })
        });

        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
            throw new Error(data.error || `Synthesis server responded with status: ${response.status}`);
        }
        if (!data.synthesis) {
            throw new Error("The synthesis response had no text.");
        }
        const provider = typeof data.provider === "string" ? data.provider : "";
        return {
            synthesis: provider
                ? `${data.synthesis}\n\n---\n\nSummary produced by the ${provider} provider.`
                : data.synthesis,
            voiceSummary: data.voiceSummary || "",
            // The server marks a run it could not summarize, so the UI does not claim
            // an analysis that never happened.
            degraded: Boolean(data.degraded),
        };
    } catch (error) {
        console.error("Error in synthesizeResults:", error);
        // Do not dead-end the run: report what the worker agents returned, in their
        // own words, and say plainly that the summary model was unavailable.
        const sections = results
            .map((agent) => {
                const payload: any = (agent as any).data || (agent as any).result;
                if (!payload) return null;
                const text = typeof payload === "string" ? payload : JSON.stringify(payload, null, 2);
                return `### ${(agent as any).name || "Agent"}\n\n${text}`;
            })
            .filter(Boolean);
        const reason = error instanceof Error ? error.message : "unknown error";
        const synthesis =
            `### Summary for ${prompt}\n\nThe summary model could not be reached (${reason}). ` +
            `The agent results below are exactly what each source returned.\n\n` +
            sections.join("\n\n");
        return {
            synthesis,
            voiceSummary: "The summary model was unavailable. The agent results are on screen.",
            degraded: true,
        };
    }
};

export const saveQueryResults = async (prompt: string, synthesis: string, agents: string[], results: AgentResultData[]): Promise<string> => {
    try {
        const response = await fetch(`${BACKEND_URL}/api/save-query`, {
            method: 'POST',
            headers: { 
                'Content-Type': 'application/json',
                ...getAuthHeaders()
            },
            body: JSON.stringify({ prompt, synthesis, agents, results })
        });
        if (!response.ok) throw new Error("Failed to save query on server");
        const data = await response.json();
        // Anonymous runs get a session token that owns the row. Keep it, or the
        // report can never be reopened by this browser.
        if (data && typeof data.guestToken === 'string' && data.guestToken) {
            localStorage.setItem('curecoders_guest_token', data.guestToken);
        }
        return data.queryId || '';
    } catch (error) {
        console.error("Failed to save query:", error);
        return '';
    }
};

export const initializeChat = (prompt: string, results: AgentResultData[], summary: string) => {
    const context = `You are a pharmaceutical industry analyst AI. The user's initial query was: "${prompt}". After running several data agents, the following executive summary was generated: "${summary}". Here is the raw data that informed the summary: ${JSON.stringify(results, null, 2)}. Your role is to answer follow-up questions concisely based ONLY on the provided context. Do not invent new data. If the answer is not in the context, state that clearly.`;

    chatHistory = [
        { role: 'user', parts: [{ text: context }] },
        { role: 'model', parts: [{ text: "Understood. I've analyzed the report and the underlying data. I'm ready for your follow-up questions." }] }
    ];
};

export const sendMessage = async (message: string): Promise<string> => {
    try {
        const response = await fetch(`${BACKEND_URL}/api/chat`, {
            method: 'POST',
            headers: { 
                'Content-Type': 'application/json',
                ...getAuthHeaders()
            },
            body: JSON.stringify({ message, history: chatHistory })
        });

        if (!response.ok) {
            throw new Error(`Chat server responded with status: ${response.status}`);
        }

        const data = await response.json();
        const text = data.text || '';
        
        // Append message and response to local chat session history
        chatHistory.push({ role: 'user', parts: [{ text: message }] });
        chatHistory.push({ role: 'model', parts: [{ text }] });

        return text;
    } catch (error) {
        console.error("Error in sendMessage:", error);
        return `[Connection Error] Could not connect to backend assistant. Detailed error: ${(error as any).message}`;
    }
};