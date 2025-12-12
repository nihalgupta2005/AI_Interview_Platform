import React from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import UploadResume from './components/UploadResume';
import MonitorView from './components/MonitorView';
import InterviewRoom from './components/InterviewRoom';
import ErrorBoundary from './components/ErrorBoundary';

function App() {
    return (
        <ErrorBoundary>
            <Router>
                <Routes>
                    <Route path="/" element={<UploadResume />} />
                    <Route path="/monitor/:sessionId" element={<MonitorView />} />
                    <Route path="/interview/:sessionId" element={<InterviewRoom />} />
                </Routes>
            </Router>
        </ErrorBoundary>
    );
}

export default App;
