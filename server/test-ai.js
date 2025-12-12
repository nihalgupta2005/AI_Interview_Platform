const { generateNextQuestion, gradeResponse } = require('./services/aiService');
require('dotenv').config();

async function test() {
    console.log("Testing AI Service...");

    const mockResume = "Experienced Full Stack Developer proficient in React, Node.js, and MongoDB. Built several web applications.";
    const mockHistory = [
        { role: 'ai', content: "Hello, welcome to the interview." },
        { role: 'candidate', content: "Hi, thank you." }
    ];

    console.log("\n--- Generating Question ---");
    const question = await generateNextQuestion(mockHistory, mockResume);
    console.log("Generated Question:", question);

    const mockAnswer = "React is a JavaScript library for building user interfaces. It uses a virtual DOM.";
    console.log("\n--- Grading Response ---");
    console.log("Question:", question);
    console.log("Answer:", mockAnswer);

    const grade = await gradeResponse(question, mockAnswer);
    console.log("Grade:", grade);
}

test();
