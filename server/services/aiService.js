const { ChatOpenAI } = require("@langchain/openai");
const { HumanMessage, SystemMessage } = require("@langchain/core/messages");
require('dotenv').config();

// List of free models to try (fallback on rate limit)
const FREE_MODELS = [
    "google/gemini-2.0-flash-exp:free",
    "meta-llama/llama-3.2-3b-instruct:free",
    "qwen/qwen-2-7b-instruct:free",
    "mistralai/mistral-7b-instruct:free",
];

let currentModelIndex = 0;

// Function to create a chat model with a specific model
const createChatModel = (modelName) => new ChatOpenAI({
    apiKey: process.env.OPENROUTER_API_KEY,
    configuration: {
        baseURL: "https://openrouter.ai/api/v1",
    },
    model: modelName,
    temperature: 0.7,
    timeout: 30000,
    maxRetries: 1, // Lower retries, we'll handle fallback manually
});

let chatModel = createChatModel(FREE_MODELS[0]);

/**
 * Generates the next interview question based on history and resume.
 * @param {Array} history - List of previous interactions [{role, content}]
 * @param {String} resumeText - The candidate's resume content
 * @returns {Promise<String>} - The generated question
 */
async function generateNextQuestion(history, resumeText) {
    try {
        const historyText = history.map(h => `${h.role.toUpperCase()}: ${h.content}`).join("\n");

        // Extract just the AI questions to make it clearer what's been asked
        const priorQuestions = history
            .filter(h => h.role === 'ai')
            .map((q, i) => `${i + 1}. ${q.content}`)
            .join("\n");

        const messages = [
            new SystemMessage(
                `You are a professional technical interviewer conducting a live interview.

RULES:
- Ask ONE clear, concise technical question
- NEVER repeat a question that was already asked
- Focus on skills from the candidate's resume
- Progress logically based on previous answers
- If the candidate gave a good answer, go deeper; if weak, try a different topic

CANDIDATE'S RESUME:
${resumeText.length > 3000 ? resumeText.substring(0, 3000) : resumeText}

QUESTIONS ALREADY ASKED (DO NOT REPEAT):
${priorQuestions || "None yet - ask an opening question about their experience."}`
            ),
            new HumanMessage(
                `CONVERSATION SO FAR:
${historyText || "Interview just started."}

Generate your next interview question (different from any above):`
            ),
        ];

        const response = await chatModel.invoke(messages);
        return response.content.trim();
    } catch (error) {
        console.error("Error generating question:", error.message || error);

        // On rate limit error, try next model
        if (error.status === 429 || error.code === 429) {
            currentModelIndex = (currentModelIndex + 1) % FREE_MODELS.length;
            const newModel = FREE_MODELS[currentModelIndex];
            console.log(`Rate limited! Switching to model: ${newModel}`);
            chatModel = createChatModel(newModel);

            // Try once more with new model
            try {
                const response = await chatModel.invoke(messages);
                return response.content.trim();
            } catch (retryError) {
                console.error("Retry also failed:", retryError.message);
            }
        }

        // Generate a unique fallback question based on history to avoid repetition
        const questionNumber = history.filter(h => h.role === 'ai').length + 1;
        const fallbackQuestions = [
            "Could you tell me about your most challenging project?",
            "What technical skills are you most proud of developing?",
            "Can you walk me through a problem you solved recently?",
            "What interests you most about this role?",
            "How do you approach learning new technologies?",
            "Tell me about a time you had to debug a difficult issue.",
            "What's your experience with team collaboration?",
            "How do you handle tight deadlines?"
        ];
        return fallbackQuestions[(questionNumber - 1) % fallbackQuestions.length];
    }
}

/**
 * Grades the candidate's response.
 * @param {String} question - The question asked
 * @param {String} answer - The candidate's answer
 * @returns {Promise<Object>} - { score: number }
 */
async function gradeResponse(question, answer) {
    try {
        const messages = [
            new SystemMessage(
                `You are an AI evaluator. 
         Rate the relevancy and correctness of the candidate's answer to the technical question.
         Return ONLY a JSON object with a single key "score" which is a number between 0 and 10.
         0 being completely irrelevant/wrong, 10 being perfect.
         Do not output markdown code blocks, just the raw JSON string.`
            ),
            new HumanMessage(
                `Question: ${question}
         Answer: ${answer}`
            ),
        ];

        const response = await chatModel.invoke(messages);

        // Attempt to parse JSON from the response
        let content = response.content.trim();
        // Clean up if the model wraps in code blocks
        content = content.replace(/```json/g, '').replace(/```/g, '').trim();

        const result = JSON.parse(content);
        return { score: result.score || 0 };
    } catch (error) {
        console.error("Error grading response:", error.message);
        // Log the raw response if it's a JSON parse error for debugging
        if (error instanceof SyntaxError) {
            console.error("Failed to parse AI response. Raw content:", error.message);
        }
        return { score: 5 }; // Default fallback
    }
}

/**
 * Generates a comprehensive interview report based on all Q&A.
 * @param {Array} history - List of all interactions [{role, content}]
 * @param {String} resumeText - The candidate's resume content
 * @returns {Promise<Object>} - Interview report object
 */
async function generateInterviewReport(history, resumeText) {
    try {
        const historyText = history.map(h => `${h.role.toUpperCase()}: ${h.content}`).join("\n\n");

        const messages = [
            new SystemMessage(
                `You are an expert interview evaluator. Analyze the following interview and provide a comprehensive candidate assessment.

CANDIDATE'S RESUME:
${resumeText.length > 2000 ? resumeText.substring(0, 2000) : resumeText}

Generate a JSON report with the following structure:
{
    "overallScore": <number 1-10>,
    "recommendation": "<STRONG HIRE | HIRE | MAYBE | NO HIRE>",
    "technicalSkills": {
        "score": <number 1-10>,
        "feedback": "<brief assessment>"
    },
    "communication": {
        "score": <number 1-10>,
        "feedback": "<brief assessment>"
    },
    "problemSolving": {
        "score": <number 1-10>,
        "feedback": "<brief assessment>"
    },
    "strengths": ["<strength1>", "<strength2>", ...],
    "areasForImprovement": ["<area1>", "<area2>", ...],
    "summary": "<2-3 sentence overall summary>"
}

Return ONLY valid JSON, no additional text.`
            ),
            new HumanMessage(
                `INTERVIEW TRANSCRIPT:
${historyText}

Generate the interview report:`
            ),
        ];

        const response = await chatModel.invoke(messages);
        let content = response.content.trim();
        content = content.replace(/```json/g, '').replace(/```/g, '').trim();

        const report = JSON.parse(content);
        return report;
    } catch (error) {
        console.error("Error generating report:", error.message);

        // Try next model on rate limit
        if (error.status === 429 || error.code === 429) {
            currentModelIndex = (currentModelIndex + 1) % FREE_MODELS.length;
            chatModel = createChatModel(FREE_MODELS[currentModelIndex]);
            console.log(`Rate limited on report! Trying: ${FREE_MODELS[currentModelIndex]}`);
        }

        // Return a basic fallback report
        const questionCount = history.filter(h => h.role === 'ai').length;
        const answerCount = history.filter(h => h.role === 'candidate').length;

        return {
            overallScore: 5,
            recommendation: "MAYBE",
            technicalSkills: { score: 5, feedback: "Unable to fully evaluate due to system limitations." },
            communication: { score: 5, feedback: "Interview completed with " + answerCount + " responses." },
            problemSolving: { score: 5, feedback: "Requires further evaluation." },
            strengths: ["Completed the interview process"],
            areasForImprovement: ["Further assessment recommended"],
            summary: `Interview completed with ${questionCount} questions and ${answerCount} answers. AI evaluation was limited - manual review recommended.`
        };
    }
}

module.exports = { generateNextQuestion, gradeResponse, generateInterviewReport };
