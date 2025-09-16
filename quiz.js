// Quiz Application JavaScript

function QuizViewModel() {
    var self = this;

    // Observables
    self.availableQuizzes = ko.observableArray([]);
    self.selectedQuiz = ko.observable(null);
    self.originalQuestions = ko.observableArray([]);
    self.questions = ko.observableArray([]);
    self.currentQuestionIndex = ko.observable(0);
    self.selectedAnswers = ko.observableArray([]);
    self.userAnswers = ko.observableArray([]);
    self.score = ko.observable(0);
    self.loading = ko.observable(false);
    self.error = ko.observable(null);
    self.showResults = ko.observable(false);
    self.timeRemaining = ko.observable('90:00');
    self.timeUsed = ko.observable('0:00');
    self.reviewMode = ko.observable(false);
    self.showCorrectAnswers = ko.observable(false);
    self.showExplanations = ko.observable(false);
    self.timerInterval = null;
    self.startTime = null;

    // New observables for multiple attempts
    self.attemptId = ko.observable(null);
    self.attempts = ko.observableArray([]);
    self.showAttemptHistory = ko.observable(false);
    self.randomizationSeed = ko.observable(null);

    // Load quizzes (only needed for index.html)
    self.loadQuizzes = function() {
        if (!document.getElementById('quiz-app')) return; // Only load on index.html

        self.loading(true);
        self.error(null);

        fetch('quizes.json')
            .then(function(response) {
                if (!response.ok) {
                    throw new Error('Failed to load quizzes');
                }
                return response.json();
            })
            .then(function(data) {
                self.availableQuizzes(data);
                self.loading(false);
            })
            .catch(function(error) {
                self.error('Failed to load quizzes: ' + error.message);
                self.loading(false);
            });
    };

    // Parse query parameters
    self.getQueryParam = function(name) {
        var urlParams = new URLSearchParams(window.location.search);
        return urlParams.get(name);
    };

    // Initialize quiz based on URL parameters
    self.initializeFromUrl = function() {
        if (!document.getElementById('quiz-app') || document.getElementById('quiz-app').parentElement.id === 'attempts-app') {
            return; // Only initialize on quiz.html
        }

        var quizId = self.getQueryParam('quizId');
        var attemptId = self.getQueryParam('attemptId');

        if (attemptId) {
            self.loadAttemptFromStorage(attemptId);
        } else if (quizId) {
            self.loadQuizById(quizId);
        } else {
            window.location.href = 'index.html';
        }
    };

    // Load quiz by ID
    self.loadQuizById = function(quizId) {
        self.loading(true);
        self.error(null);

        fetch('quizes.json')
            .then(function(response) {
                if (!response.ok) throw new Error('Failed to load quizzes');
                return response.json();
            })
            .then(function(quizzes) {
                var quiz = quizzes.find(function(q) { return q.id === quizId; });
                if (quiz) {
                    self.selectedQuiz(quiz);
                    self.availableQuizzes(quizzes);
                    self.startNewAttempt();
                    self.loadQuestions(quiz.file);
                } else {
                    self.error('Quiz not found');
                    self.loading(false);
                }
            })
            .catch(function(error) {
                self.error('Failed to load quiz: ' + error.message);
                self.loading(false);
            });
    };

    // Load attempt from storage
    self.loadAttemptFromStorage = function(attemptId) {
        var allAttempts = JSON.parse(localStorage.getItem('quizAttempts') || '[]');
        var attempt = allAttempts.find(function(a) { return a.attemptId === attemptId; });

        if (!attempt) {
            self.error('Attempt not found');
            self.loading(false);
            return;
        }

        // Load quiz info
        fetch('quizes.json')
            .then(function(response) {
                if (!response.ok) throw new Error('Failed to load quizzes');
                return response.json();
            })
            .then(function(quizzes) {
                var quiz = quizzes.find(function(q) { return q.id === attempt.quizId; });
                if (quiz) {
                    self.selectedQuiz(quiz);
                    self.availableQuizzes(quizzes);
                    self.loadAttempt(attempt);
                    self.loadQuestions(quiz.file);
                } else {
                    self.error('Quiz not found for this attempt');
                    self.loading(false);
                }
            })
            .catch(function(error) {
                self.error('Failed to load quiz: ' + error.message);
                self.loading(false);
            });
    };

    // Select a quiz (deprecated - now uses URL parameters)
    self.selectQuiz = function(quiz) {
        window.location.href = 'quiz.html?quizId=' + quiz.id;
    };

    self.startNewAttempt = function() {
        // Generate new attempt ID and seed
        self.attemptId(self.generateAttemptId());
        self.randomizationSeed(Math.floor(Math.random() * 1000000));

        // Reset state for new attempt
        self.currentQuestionIndex(0);
        self.selectedAnswers([]);
        self.userAnswers([]);
        self.score(0);
        self.showResults(false);
        self.reviewMode(false);
        self.showCorrectAnswers(false);
        self.showExplanations(false);
        self.showAttemptHistory(false);
        self.timeRemaining('90:00');
        self.timeUsed('0:00');

        if (self.timerInterval) {
            clearInterval(self.timerInterval);
        }

        self.saveProgress();
    };

    self.loadAttemptsForQuiz = function() {
        if (!self.selectedQuiz()) return;

        var allAttempts = JSON.parse(localStorage.getItem('quizAttempts') || '[]');
        var quizAttempts = allAttempts.filter(function(attempt) {
            return attempt.quizId === self.selectedQuiz().id;
        });
        self.attempts(quizAttempts);
    };

    self.loadAttempt = function(attempt) {
        self.attemptId(attempt.attemptId);
        self.randomizationSeed(attempt.randomizationSeed);
        self.currentQuestionIndex(attempt.currentQuestionIndex || 0);
        self.selectedAnswers(attempt.selectedAnswers || []);
        self.userAnswers(attempt.userAnswers || []);
        self.score(attempt.score || 0);
        self.showResults(attempt.showResults || false);
        self.reviewMode(attempt.reviewMode || false);
        self.showCorrectAnswers(attempt.showCorrectAnswers || false);
        self.showExplanations(attempt.showExplanations || false);
        self.timeRemaining(attempt.timeRemaining || '90:00');
        self.timeUsed(attempt.timeUsed || '0:00');

        // Reload questions with the specific seed
        self.questions(self.randomizeQuestions());

        self.showAttemptHistory(false);
        self.saveProgress();
    };

    self.saveAttempt = function() {
        if (!self.attemptId() || !self.selectedQuiz()) return;

        var attempt = {
            attemptId: self.attemptId(),
            quizId: self.selectedQuiz().id,
            randomizationSeed: self.randomizationSeed(),
            currentQuestionIndex: self.currentQuestionIndex(),
            selectedAnswers: self.selectedAnswers(),
            userAnswers: self.userAnswers(),
            score: self.score(),
            showResults: self.showResults(),
            reviewMode: self.reviewMode(),
            showCorrectAnswers: self.showCorrectAnswers(),
            showExplanations: self.showExplanations(),
            timeRemaining: self.timeRemaining(),
            timeUsed: self.timeUsed(),
            date: Date.now(),
            scorePercentage: self.scorePercentage(),
            totalQuestions: self.questions().length,
            passingScore: self.selectedQuiz().passingScore,
            completed: self.quizComplete()
        };

        var allAttempts = JSON.parse(localStorage.getItem('quizAttempts') || '[]');

        // Remove existing attempt with same ID
        allAttempts = allAttempts.filter(function(a) {
            return a.attemptId !== self.attemptId();
        });

        // Add updated attempt
        allAttempts.push(attempt);

        localStorage.setItem('quizAttempts', JSON.stringify(allAttempts));
    };

    // Load questions for selected quiz
    self.loadQuestions = function(quizFile) {
        self.loading(true);
        self.error(null);

        fetch(quizFile)
            .then(function(response) {
                if (!response.ok) {
                    throw new Error('Failed to load quiz questions');
                }
                return response.json();
            })
            .then(function(data) {
                // Store original questions
                self.originalQuestions(data.questions);

                // Randomize and set questions
                self.questions(self.randomizeQuestions());
                self.loading(false);

                // Start timer
                self.startTimer(data.timeLimit || 90);

                // Save progress
                self.saveProgress();
            })
            .catch(function(error) {
                self.error('Failed to load quiz questions: ' + error.message);
                self.loading(false);
            });
    };

    // Timer functions
    self.startTimer = function(minutes) {
        self.startTime = Date.now();
        var totalSeconds = minutes * 60;

        if (self.timerInterval) {
            clearInterval(self.timerInterval);
        }

        self.timerInterval = setInterval(function() {
            totalSeconds--;

            var hours = Math.floor(totalSeconds / 3600);
            var minutes = Math.floor((totalSeconds % 3600) / 60);
            var seconds = totalSeconds % 60;

            if (totalSeconds >= 0) {
                self.timeRemaining(
                    (hours > 0 ? hours + ':' : '') +
                    String(minutes).padStart(2, '0') + ':' +
                    String(seconds).padStart(2, '0')
                );
            } else {
                // Show negative time when expired
                var absSeconds = Math.abs(totalSeconds);
                var negHours = Math.floor(absSeconds / 3600);
                var negMinutes = Math.floor((absSeconds % 3600) / 60);
                var negSeconds = absSeconds % 60;

                self.timeRemaining(
                    '-' + (negHours > 0 ? negHours + ':' : '') +
                    String(negMinutes).padStart(2, '0') + ':' +
                    String(negSeconds).padStart(2, '0')
                );
            }

            // Update time used
            var elapsed = Math.floor((Date.now() - self.startTime) / 1000);
            var usedHours = Math.floor(elapsed / 3600);
            var usedMinutes = Math.floor((elapsed % 3600) / 60);
            var usedSeconds = elapsed % 60;

            self.timeUsed(
                (usedHours > 0 ? usedHours + ':' : '') +
                String(usedMinutes).padStart(2, '0') + ':' +
                String(usedSeconds).padStart(2, '0')
            );

            // Save progress
            self.saveProgress();
        }, 1000);
    };

    // Computed observables
    self.currentQuestion = ko.computed(function() {
        return self.questions()[self.currentQuestionIndex()];
    });

    self.quizComplete = ko.computed(function() {
        return self.currentQuestionIndex() >= self.questions().length && self.questions().length > 0;
    });

    self.scorePercentage = ko.computed(function() {
        if (self.questions().length === 0) return 0;
        return Math.round((self.score() / self.questions().length) * 100);
    });

    self.passingScore = ko.computed(function() {
        return self.selectedQuiz() ? self.selectedQuiz().passingScore : 75;
    });

    self.canSubmit = ko.computed(function() {
        if (!self.currentQuestion()) return false;
        return self.selectedAnswers().length === self.currentQuestion().number_of_correct_answers;
    });

    self.formattedQuestionText = ko.computed(function() {
        if (!self.currentQuestion()) return '';
        return self.formatCodeBlocks(self.currentQuestion().text);
    });

    self.userLastAnswerCorrect = ko.computed(function() {
        if (self.userAnswers().length === 0) return false;
        var lastAnswer = self.userAnswers()[self.userAnswers().length - 1];
        return lastAnswer ? lastAnswer.correct : false;
    });

    // Methods
    self.generateAttemptId = function() {
        return 'attempt_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
    };

    self.seededRandom = function(seed) {
        var x = Math.sin(seed++) * 10000;
        return x - Math.floor(x);
    };

    self.shuffleArray = function(array, seed = null) {
        var shuffled = [...array];
        for (var i = shuffled.length - 1; i > 0; i--) {
            var j;
            if (seed !== null) {
                j = Math.floor(self.seededRandom(seed + i) * (i + 1));
            } else {
                j = Math.floor(Math.random() * (i + 1));
            }
            [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        return shuffled;
    };

    self.randomizeQuestions = function() {
        var originalQuestions = self.originalQuestions();
        if (originalQuestions.length === 0) return [];

        var seed = self.randomizationSeed();
        var questionSeed = seed ? parseInt(seed) : null;

        // Randomize question order with seed
        var shuffledQuestions = self.shuffleArray(originalQuestions, questionSeed);

        // Randomize answer order for each question with seed
        return shuffledQuestions.map(function(question, questionIndex) {
            var answerSeed = questionSeed ? questionSeed + questionIndex * 1000 : null;
            var shuffledQuestion = {
                ...question,
                answers: self.shuffleArray(question.answers, answerSeed),
                originalId: question.id // Keep track of original question ID
            };

            // Format answer texts
            shuffledQuestion.answers.forEach(function(answer) {
                answer.formattedText = self.formatCodeBlocks(answer.text);
                answer.originalId = answer.id; // Keep track of original answer ID

                // Ensure explanation field exists
                if (!answer.explanation) {
                    answer.explanation = '';
                }
            });

            return shuffledQuestion;
        });
    };

    self.formatCodeBlocks = function(text) {
        if (!text) return '';

        // First decode HTML entities and escape sequences
        var decoded = text
            .replace(/\\n/g, '\n')
            .replace(/\\t/g, '\t')
            .replace(/\\"/g, '"')
            .replace(/\\'/g, "'")
            .replace(/\\\\/g, '\\');

        // Process code blocks first to preserve indentation
        var processed = decoded.replace(/```([^`]+)```/g, function(match, code) {
            // Preserve whitespace and line breaks in code blocks
            var preservedCode = code.replace(/\n/g, '<br>').replace(/  /g, '&nbsp;&nbsp;');
            return '<div class="code-block">' + preservedCode.trim() + '</div>';
        });

        // Convert remaining line breaks to HTML breaks for questions
        processed = processed.replace(/\n/g, '<br>');

        // Process inline code
        return processed.replace(/`([^`]+)`/g, '<code class="bg-gray-100 text-gray-800 px-1 py-0.5 rounded text-sm font-mono">$1</code>');
    };

    self.formatExplanation = function(text) {
        if (!text) return '';

        // First decode escape sequences
        var decoded = text
            .replace(/\\n/g, '\n')
            .replace(/\\t/g, '\t')
            .replace(/\\"/g, '"')
            .replace(/\\'/g, "'")
            .replace(/\\\\/g, '\\');

        // Process code blocks first to preserve indentation
        var processed = decoded.replace(/```([^`]+)```/g, function(match, code) {
            // Preserve whitespace and line breaks in code blocks
            var preservedCode = code.replace(/\n/g, '<br>').replace(/  /g, '&nbsp;&nbsp;');
            return '<div class="code-block">' + preservedCode.trim() + '</div>';
        });

        // Convert remaining line breaks to HTML breaks
        processed = processed.replace(/\n/g, '<br>');

        // Process inline code
        return processed.replace(/`([^`]+)`/g, '<code class="bg-gray-100 text-gray-800 px-1 py-0.5 rounded text-sm font-mono">$1</code>');
    };

    self.toggleAnswer = function(index) {
        if (self.showResults()) return;

        var answerIndex = self.selectedAnswers().indexOf(index);
        if (answerIndex > -1) {
            self.selectedAnswers.splice(answerIndex, 1);
        } else {
            if (self.selectedAnswers().length < self.currentQuestion().number_of_correct_answers) {
                self.selectedAnswers.push(index);
            }
        }
    };

    self.isAnswerSelected = function(index) {
        return self.selectedAnswers().indexOf(index) > -1;
    };

    self.submitAnswer = function() {
        if (!self.canSubmit()) return;

        var currentQ = self.currentQuestion();
        var isCorrect = true;

        // Check if selected answers match correct answers
        var correctAnswerIndices = [];
        currentQ.answers.forEach(function(answer, index) {
            if (answer.correct) {
                correctAnswerIndices.push(index);
            }
        });

        // Sort both arrays for comparison
        var sortedSelected = [...self.selectedAnswers()].sort(function(a, b) { return a - b; });
        var sortedCorrect = correctAnswerIndices.sort(function(a, b) { return a - b; });

        var answerCorrect = JSON.stringify(sortedSelected) === JSON.stringify(sortedCorrect);

        // Store user answer
        self.userAnswers.push({
            questionIndex: self.currentQuestionIndex(),
            questionId: currentQ.originalId,
            selectedAnswers: [...self.selectedAnswers()],
            correct: answerCorrect
        });

        if (answerCorrect) {
            self.score(self.score() + 1);
        }

        self.showResults(true);
        self.saveProgress();
    };

    self.nextQuestion = function() {
        if (self.currentQuestionIndex() < self.questions().length - 1) {
            self.currentQuestionIndex(self.currentQuestionIndex() + 1);
            self.selectedAnswers([]);
            self.showResults(false);
            self.saveProgress();
        }
    };

    self.previousQuestion = function() {
        if (self.currentQuestionIndex() > 0) {
            self.currentQuestionIndex(self.currentQuestionIndex() - 1);
            self.selectedAnswers([]);
            self.showResults(false);
            self.saveProgress();
        }
    };

    self.retakeQuiz = function() {
        self.startNewAttempt();
        self.questions(self.randomizeQuestions());

        // Restart timer
        if (self.selectedQuiz()) {
            self.startTimer(self.selectedQuiz().timeLimit || 90);
        }
    };

    self.toggleReviewMode = function() {
        self.reviewMode(!self.reviewMode());
    };

    self.toggleShowCorrectAnswers = function() {
        self.showCorrectAnswers(!self.showCorrectAnswers());
    };

    self.toggleExplanations = function() {
        self.showExplanations(!self.showExplanations());
    };

    self.selectNewQuiz = function() {
        if (self.timerInterval) {
            clearInterval(self.timerInterval);
        }
        window.location.href = 'index.html';
    };

  
    // localStorage functions
    self.saveProgress = function() {
        var progress = {
            selectedQuiz: self.selectedQuiz(),
            attemptId: self.attemptId(),
            showAttemptHistory: self.showAttemptHistory(),
            currentQuestionIndex: self.currentQuestionIndex(),
            userAnswers: self.userAnswers(),
            score: self.score(),
            timeRemaining: self.timeRemaining(),
            timeUsed: self.timeUsed(),
            questions: self.questions(),
            reviewMode: self.reviewMode(),
            showCorrectAnswers: self.showCorrectAnswers(),
            showExplanations: self.showExplanations()
        };
        localStorage.setItem('quizProgress', JSON.stringify(progress));

        // Also save attempt data if we have an attempt ID
        if (self.attemptId()) {
            self.saveAttempt();
        }
    };

    self.loadSavedProgress = function() {
        // Only used for index.html, but we don't need to restore progress there
        // Progress is now managed through URL parameters and localStorage attempts
    };

    // Initialize based on current page
    self.initialize = function() {
        if (document.getElementById('quiz-app') && document.getElementById('quiz-app').parentElement.id !== 'attempts-app') {
            // This is index.html or quiz.html
            if (window.location.pathname.endsWith('quiz.html')) {
                self.initializeFromUrl();
            } else {
                self.loadQuizzes();
            }
        }
        // attempts.html has its own view model
    };
}

// Apply Knockout bindings when DOM is ready
document.addEventListener('DOMContentLoaded', function() {
    var quizApp = document.getElementById('quiz-app');
    if (quizApp) {
        var viewModel = new QuizViewModel();
        viewModel.initialize();
        ko.applyBindings(viewModel, quizApp);
    }
});
