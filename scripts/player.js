// player.js - Player Logic - FIXED VERSION
class GamePlayer {
    constructor() {
        this.playerId = null;
        this.playerName = null;
        this.gamePin = null;
        this.currentGame = null;
        this.score = 0;
        this.currentQuestion = null;
        this.selectedAnswer = null;
        this.gameState = 'joining';
        
        this.init();
    }

    async init() {
        console.log('🎯 Initializing Player...');
        
        // Wait for Firebase to be ready
        try {
            if (window.sharedStorage && typeof window.sharedStorage.waitForInitialization === 'function') {
                console.log('⏳ Waiting for Firebase initialization...');
                await window.sharedStorage.waitForInitialization();
                console.log('✅ Firebase ready, setting up player...');
            } else {
                console.log('⚠️ sharedStorage not available, waiting...');
                await new Promise(resolve => setTimeout(resolve, 3000));
            }
        } catch (error) {
            console.error('❌ Error waiting for Firebase:', error);
        }
        
        this.setupEventListeners();
        this.checkUrlParams();
        console.log('✅ Player system fully initialized');
    }

    setupEventListeners() {
        // Listen for game state changes
        this.setupGameListeners();
        
        // Listen for question changes
        this.setupQuestionListeners();
    }

    setupGameListeners() {
        // This will be set when we join a game
    }

    setupQuestionListeners() {
        // This will be set when we join a game
    }

    checkUrlParams() {
        const urlParams = new URLSearchParams(window.location.search);
        const pin = urlParams.get('pin');
        const name = urlParams.get('name');
        
        if (pin) {
            document.getElementById('game-pin').value = pin;
        }
        if (name) {
            document.getElementById('player-name').value = name;
        }
        
        // Auto-join if both are provided
        if (pin && name) {
            setTimeout(() => this.joinGame(), 500);
        }
    }

    async joinGame() {
        this.gamePin = document.getElementById('game-pin').value.trim();
        this.playerName = document.getElementById('player-name').value.trim();

        if (!this.gamePin || this.gamePin.length !== 6) {
            alert('Please enter a valid 6-digit game PIN');
            return;
        }

        if (!this.playerName) {
            alert('Please enter your name');
            return;
        }

        // Generate player ID
        this.playerId = sharedStorage.generatePlayerId();

        try {
            // Check if game exists
            this.currentGame = await sharedStorage.readData(`games/${this.gamePin}`);
            
            if (!this.currentGame) {
                alert('Game not found. Please check the PIN.');
                return;
            }

            if (this.currentGame.state === 'finished') {
                alert('This game has already ended.');
                return;
            }

            // Check if player name already exists
            const existingPlayers = Object.values(this.currentGame.players || {});
            const nameExists = existingPlayers.some(player => 
                player.name.toLowerCase() === this.playerName.toLowerCase()
            );
            
            if (nameExists) {
                alert('This name is already taken in this game. Please choose a different name.');
                return;
            }

            // Register player
            const playerData = {
                id: this.playerId,
                name: this.playerName,
                joined: Date.now(),
                score: 0,
                status: 'waiting'
            };

            await sharedStorage.updateData(`games/${this.gamePin}/players/${this.playerId}`, playerData);

            // Switch to waiting screen
            this.showScreen('waiting-screen');
            document.getElementById('player-display-name').textContent = this.playerName;
            document.getElementById('display-game-pin').textContent = this.gamePin;

            // Start listening for game updates
            this.startGameListening();

            console.log(`🎯 Player ${this.playerName} joined game ${this.gamePin}`);

        } catch (error) {
            console.error('❌ Failed to join game:', error);
            alert('Failed to join game. Please check your connection and try again.');
        }
    }

    startGameListening() {
        // Listen for game state changes
        sharedStorage.listenToData(`games/${this.gamePin}`, (game) => {
            if (!game) return;
            
            this.currentGame = game;
            this.updateGameState(game.state);
            this.updatePlayersList(game.players);
        });

        // Listen for current question
        sharedStorage.listenToData(`games/${this.gamePin}/currentQuestion`, (question) => {
            if (question && this.gameState === 'playing') {
                this.showQuestion(question);
            }
        });
    }

    updateGameState(state) {
        this.gameState = state;
        
        switch (state) {
            case 'waiting':
                this.showScreen('waiting-screen');
                break;
            case 'playing':
                this.showScreen('game-screen');
                this.showScreen('live-leaderboard-panel');
                break;
            case 'finished':
                this.showScreen('results-screen');
                this.showFinalResults();
                break;
        }
    }

    updatePlayersList(players) {
        const container = document.getElementById('lobby-players');
        if (!container) return;
        
        const playerList = Object.values(players || {});
        
        if (playerList.length === 0) {
            container.innerHTML = '<p class="no-data">No players yet</p>';
            return;
        }

        container.innerHTML = playerList.map(player => `
            <div class="player-card ${player.id === this.playerId ? 'you' : ''}">
                <div class="player-name">${player.name} ${player.id === this.playerId ? '(You)' : ''}</div>
                <div class="player-status">${player.status || 'waiting'}</div>
            </div>
        `).join('');
    }

    showQuestion(questionData) {
        this.currentQuestion = questionData.question;
        this.selectedAnswer = null;
        
        // Update UI
        document.getElementById('q-number').textContent = (questionData.index + 1);
        document.getElementById('game-question-text').textContent = this.currentQuestion.text;
        
        const optionsContainer = document.getElementById('game-options');
        optionsContainer.innerHTML = this.currentQuestion.options.map((option, index) => `
            <div class="option" onclick="player.selectAnswer(${index + 1})" data-option="${index + 1}">
                <span class="option-letter">${String.fromCharCode(65 + index)}</span>
                <span class="option-text">${option}</span>
            </div>
        `).join('');
        
        // Start timer
        this.startQuestionTimer(questionData.timeLimit);
        
        // Clear previous feedback
        document.getElementById('answer-feedback').classList.add('hidden');
        
        // Enable options
        document.querySelectorAll('.option').forEach(option => {
            option.style.pointerEvents = 'auto';
            option.classList.remove('selected', 'correct', 'incorrect');
        });
    }

    startQuestionTimer(timeLimit) {
        let timeLeft = timeLimit;
        document.getElementById('game-timer').textContent = timeLeft;
        
        if (this.currentTimer) {
            clearInterval(this.currentTimer);
        }
        
        this.currentTimer = setInterval(() => {
            timeLeft--;
            document.getElementById('game-timer').textContent = timeLeft;
            
            if (timeLeft <= 0) {
                clearInterval(this.currentTimer);
                this.submitAnswer(); // Auto-submit if time runs out
            }
        }, 1000);
    }

    selectAnswer(answerIndex) {
        if (this.selectedAnswer !== null) return; // Already answered
        
        this.selectedAnswer = answerIndex;
        
        // Update UI
        document.querySelectorAll('.option').forEach(option => {
            option.classList.remove('selected');
        });
        
        document.querySelector(`.option[data-option="${answerIndex}"]`).classList.add('selected');
        
        // Auto-submit after selection
        setTimeout(() => this.submitAnswer(), 500);
    }

    async submitAnswer() {
        if (this.selectedAnswer === null) {
            this.selectedAnswer = 0; // No answer selected
        }

        if (this.currentTimer) {
            clearInterval(this.currentTimer);
        }

        // Calculate time left for scoring
        const timeLeft = parseInt(document.getElementById('game-timer').textContent);
        
        // Submit answer
        const answerData = {
            playerId: this.playerId,
            playerName: this.playerName,
            answer: this.selectedAnswer,
            timeLeft: timeLeft,
            submitted: Date.now()
        };

        try {
            await sharedStorage.updateData(`games/${this.gamePin}/currentQuestion/answers/${this.playerId}`, answerData);
            
            // Show feedback
            this.showAnswerFeedback();
            
            // Disable further answers
            document.querySelectorAll('.option').forEach(option => {
                option.style.pointerEvents = 'none';
            });
            
        } catch (error) {
            console.error('❌ Failed to submit answer:', error);
        }
    }

    showAnswerFeedback() {
        const feedbackContainer = document.getElementById('answer-feedback');
        const isCorrect = this.selectedAnswer === this.currentQuestion.correctAnswer;
        
        feedbackContainer.innerHTML = `
            <div class="${isCorrect ? 'feedback-correct' : 'feedback-incorrect'}">
                <h3>${isCorrect ? '✅ Correct!' : '❌ Incorrect'}</h3>
                <p>${isCorrect ? 
                    'Great job! Points will be awarded based on your speed.' : 
                    `Correct answer was: ${String.fromCharCode(64 + this.currentQuestion.correctAnswer)}`
                }</p>
            </div>
        `;
        
        feedbackContainer.classList.remove('hidden');
        
        // Update option colors
        document.querySelectorAll('.option').forEach(option => {
            const optionNum = parseInt(option.getAttribute('data-option'));
            option.classList.remove('correct', 'incorrect');
            
            if (optionNum === this.currentQuestion.correctAnswer) {
                option.classList.add('correct');
            } else if (optionNum === this.selectedAnswer && !isCorrect) {
                option.classList.add('incorrect');
            }
        });
    }

    showFinalResults() {
        const players = Object.values(this.currentGame.players || {});
        const sortedPlayers = players.sort((a, b) => (b.score || 0) - (a.score || 0));
        
        // Update final score
        const currentPlayer = players.find(p => p.id === this.playerId);
        if (currentPlayer) {
            document.getElementById('final-score').textContent = currentPlayer.score || 0;
        }
        
        // Update leaderboard
        const leaderboardContainer = document.getElementById('final-leaderboard');
        leaderboardContainer.innerHTML = sortedPlayers.map((player, index) => `
            <div class="leaderboard-item ${player.id === this.playerId ? 'you' : ''} ${index < 3 ? 'top-three' : ''}">
                <div class="position">${index + 1}</div>
                <div class="player-name">${player.name}</div>
                <div class="player-score">${player.score || 0} pts</div>
            </div>
        `).join('');
        
        // Show achievement message
        if (currentPlayer) {
            const position = sortedPlayers.findIndex(p => p.id === this.playerId) + 1;
            this.showAchievementMessage(position, sortedPlayers.length);
        }
    }

    showAchievementMessage(position, totalPlayers) {
        let message = '';
        
        if (position === 1) {
            message = '🏆 CHAMPION! You won the game!';
        } else if (position === 2) {
            message = '🥈 Amazing! Second place!';
        } else if (position === 3) {
            message = '🥉 Great job! Third place!';
        } else if (position <= Math.ceil(totalPlayers / 2)) {
            message = '🎯 Well done! Top half finish!';
        } else {
            message = '👍 Good effort! Better luck next time!';
        }
        
        const resultsContainer = document.getElementById('results-screen');
        const achievementElement = document.createElement('div');
        achievementElement.className = 'achievement-message';
        achievementElement.innerHTML = `
            <p>${message}</p>
            <p>You finished in position ${position} out of ${totalPlayers} players!</p>
        `;
        
        resultsContainer.querySelector('.player-final-score').appendChild(achievementElement);
    }

    showScreen(screenId) {
        // Hide all screens
        document.getElementById('join-screen').classList.add('hidden');
        document.getElementById('waiting-screen').classList.add('hidden');
        document.getElementById('game-screen').classList.add('hidden');
        document.getElementById('results-screen').classList.add('hidden');
        document.getElementById('live-leaderboard-panel').classList.add('hidden');
        
        // Show target screen
        document.getElementById(screenId).classList.remove('hidden');
    }

    async leaveGame() {
        if (this.playerId && this.gamePin) {
            try {
                // Remove player from game
                await sharedStorage.deleteData(`games/${this.gamePin}/players/${this.playerId}`);
            } catch (error) {
                console.error('Error leaving game:', error);
            }
        }
        
        // Reset and go back to join screen
        this.reset();
        this.showScreen('join-screen');
    }

    playAgain() {
        this.reset();
        this.showScreen('join-screen');
        
        // Keep the game PIN for quick rejoin
        if (this.gamePin) {
            document.getElementById('game-pin').value = this.gamePin;
        }
    }

    reset() {
        this.playerId = null;
        this.playerName = null;
        this.gamePin = null;
        this.currentGame = null;
        this.score = 0;
        this.currentQuestion = null;
        this.selectedAnswer = null;
        this.gameState = 'joining';
        
        if (this.currentTimer) {
            clearInterval(this.currentTimer);
        }
    }
}

// Global player instance
let player;

// Initialize when DOM is loaded
function initPlayer() {
    player = new GamePlayer();
    console.log('✅ Player system initialized');
    
    // Make functions globally available
    window.joinGame = () => player.joinGame();
    window.leaveGame = () => player.leaveGame();
    window.playAgain = () => player.playAgain();
}

// Auto-initialize
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPlayer);
} else {
    initPlayer();
}