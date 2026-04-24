<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://github.com/user-attachments/assets/0aa67016-6eaf-458a-adb2-6e31a0763ed6" />
</div>

# Architect AI - Principal Interview Coach

Architect AI is an intelligent interview preparation tool designed specifically for candidates targeting Principal Solution Architect, Staff Engineer, and Senior Leadership roles. 

It leverages the power of Google's **Gemini 3 Flash** multimodal AI to act as an expert executive interviewer, analyzing both your spoken content and your visual/auditory delivery.

## Key Features

- 🧠 **Multimodal AI Analysis**: Uses your webcam and microphone to capture a complete interview simulation.
- 🎯 **Executive Evaluation**: Evaluates answers based on Content Relevance, Structural Format (STAR/CARL), and Delivery (Confidence, Presence, Tonality).
- 🔄 **Custom Question Bank**: Practice using a curated set of high-stakes architectural questions, or seamlessly paste in your own custom question bank. Your custom questions are automatically saved to your browser's local storage.
- ⏱️ **Real-time Feedback**: Get instant feedback, scores out of 10, and personalized improvement tips immediately after submitting your answer.

## Prerequisites

- Node.js installed
- A [Google AI Studio](https://aistudio.google.com/) account to get a free Gemini API key

## Getting Started

1. **Clone the repository and install dependencies:**
   ```bash
   npm install
   ```

2. **Set up your environment variables:**
   Create a `.env.local` file in the root directory and add your Gemini API key:
   ```env
   GEMINI_API_KEY="your_actual_gemini_api_key_here"
   ```

3. **Start the development server:**
   ```bash
   npm run dev
   ```

4. **Practice!**
   Open your browser to `http://localhost:3000` to begin your interview preparation.
