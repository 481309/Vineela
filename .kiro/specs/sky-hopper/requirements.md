# Requirements Document

## Introduction

Sky Hopper is a Flappy Bird-style arcade game built with vanilla JavaScript and the HTML5 Canvas API. The player controls a bird that falls under gravity and flaps upward on input, navigating through gaps in continuously scrolling pipes. The game tracks a score, persists a best score, ramps up difficulty over time, and presents a rich animated visual experience including a parallax background, day-night cycle, particle effects, and procedural audio.

The game is delivered as three static front-end files (index.html, style.css, game.js) served by a small embedded Java HTTP server (Server.java). A build script (build-exe.bat) packages the server and assets into a self-contained Windows executable (SkyHopper.exe) using jpackage.

This document captures the behavior of the feature as it currently exists in the workspace.

## Glossary

- **Sky_Hopper**: The complete game application, including front-end and server.
- **Game_Engine**: The client-side JavaScript runtime (game.js) responsible for physics, rendering, state, and input.
- **Bird**: The player-controlled character with position, vertical velocity, radius, and rotation.
- **Pipe**: An obstacle pair consisting of a top segment and bottom segment separated by a vertical gap.
- **Gap**: The fixed-height vertical opening between a Pipe's top and bottom segments through which the Bird must pass. Gap height is 190 pixels.
- **Flap**: The upward impulse applied to the Bird's vertical velocity in response to player input.
- **Terminal_Velocity**: The maximum downward speed of the Bird, capped at 6.5 pixels per update step (MAX_FALL).
- **Ground**: The bottom solid region of the play field, 96 pixels tall (GROUND_H).
- **Ceiling**: The top edge of the canvas at vertical position 0.
- **Score**: The count of Pipes the Bird has passed in the current game.
- **Best_Score**: The highest Score achieved across sessions, persisted in browser localStorage under key `flappy_best`.
- **Level**: The current difficulty tier, starting at 1 and increasing every 5 passed Pipes (POINTS_PER_LEVEL).
- **Pipe_Speed**: The horizontal scroll speed of Pipes, starting at 2.2 (BASE_SPEED) and capped at 6.0 (MAX_SPEED).
- **Game_State**: The current mode of the game, one of READY, PLAY, or OVER.
- **Medal**: A textual achievement tier awarded on game over based on final Score.
- **Audio_Engine**: The Web Audio API subsystem that generates procedural sound effects without asset files.
- **Mute_Toggle**: The UI control that enables or disables all sound effects.
- **HUD**: The heads-up display overlay showing Score, Level badge, and Mute_Toggle.
- **Game_Loop**: The fixed-timestep update-and-render cycle running at 60 updates per second (STEP = 1000/60 ms).
- **Static_Server**: The Java HTTP server (Server.java) that serves game files over HTTP on port 8000.
- **Build_Script**: The Windows batch script (build-exe.bat) that produces SkyHopper.exe via jpackage.

## Requirements

### Requirement 1: Bird Physics

**User Story:** As a player, I want the bird to fall and rise with realistic momentum, so that controlling it feels responsive and predictable.

#### Acceptance Criteria

1. WHILE the Game_State is PLAY, THE Game_Engine SHALL increase the Bird's downward vertical velocity by a gravity constant of 0.22 pixels per update step.
2. WHILE the Game_State is PLAY, THE Game_Engine SHALL clamp the Bird's downward vertical velocity to a Terminal_Velocity of 6.5 pixels per update step.
3. WHEN a Flap input is received during PLAY, THE Game_Engine SHALL set the Bird's vertical velocity to an upward impulse of -5.6 pixels per update step.
4. WHILE the Game_State is PLAY, THE Game_Engine SHALL set the Bird's rotation to its vertical velocity multiplied by 0.05, clamped between -0.5 and 1.4 radians.

### Requirement 2: Player Input

**User Story:** As a player, I want to control the bird with mouse, touch, or keyboard, so that I can play on any device.

#### Acceptance Criteria

1. WHEN a pointerdown event occurs on the canvas during PLAY, THE Game_Engine SHALL apply a Flap.
2. WHEN the Spacebar key or the ArrowUp key is pressed during PLAY, THE Game_Engine SHALL apply a Flap.
3. WHEN a Flap input is received WHILE the Game_State is READY, THE Game_Engine SHALL start a new game.
4. WHEN the Spacebar key or the ArrowUp key is pressed WHILE the Game_State is OVER, THE Game_Engine SHALL start a new game.
5. IF a pointerdown event occurs WHILE the Game_State is OVER, THEN THE Game_Engine SHALL take no action.
6. WHEN the Spacebar key or the ArrowUp key is pressed, THE Game_Engine SHALL prevent the browser default action for that key.

### Requirement 3: Pipe System

**User Story:** As a player, I want a continuous stream of pipes to navigate, so that the game presents an ongoing challenge.

#### Acceptance Criteria

1. WHEN a new game starts, THE Game_Engine SHALL create 4 initial Pipes spaced 240 pixels apart (PIPE_SPACING) ahead of the play field.
2. WHEN a Pipe is created, THE Game_Engine SHALL assign the Gap a randomized vertical position bounded between a minimum top of 70 pixels and a maximum top of the floor position minus the Gap height minus 90 pixels.
3. THE Game_Engine SHALL render each Pipe with a fixed width of 70 pixels (PIPE_W) and a fixed Gap height of 190 pixels (GAP).
4. WHILE the Game_State is PLAY, THE Game_Engine SHALL move every Pipe leftward by the current Pipe_Speed each update step.
5. WHEN a Pipe's right edge moves past the left edge of the canvas, THE Game_Engine SHALL remove that Pipe from the active Pipe set.
6. WHEN the rightmost Pipe's horizontal position is less than the canvas width minus 240 pixels, THE Game_Engine SHALL spawn a new Pipe 240 pixels to the right of that Pipe.

### Requirement 4: Collision Detection

**User Story:** As a player, I want the game to detect when I hit obstacles, so that the game ends fairly when I make a mistake.

#### Acceptance Criteria

1. WHILE the Game_State is PLAY, IF the Bird's horizontal extent overlaps a Pipe AND the Bird's vertical extent is above the Gap top or below the Gap bottom, THEN THE Game_Engine SHALL end the game.
2. WHILE the Game_State is PLAY, IF the Bird's bottom extent reaches the Ground surface, THEN THE Game_Engine SHALL clamp the Bird to the Ground surface and end the game.
3. WHILE the Game_State is PLAY, IF the Bird's top extent reaches the Ceiling, THEN THE Game_Engine SHALL clamp the Bird to the Ceiling and set the Bird's vertical velocity to 0 without ending the game.

### Requirement 5: Scoring

**User Story:** As a player, I want my score to increase as I pass pipes and my best score to be remembered, so that I can track progress and compete with myself.

#### Acceptance Criteria

1. WHEN the Bird's horizontal position passes the right edge of a Pipe that has not yet been counted, THE Game_Engine SHALL increment the Score by 1 and mark that Pipe as passed.
2. WHEN the Score increments, THE Game_Engine SHALL display the updated Score value in the HUD.
3. WHEN the Score increments, THE Game_Engine SHALL apply a pop animation to the Score display for 90 milliseconds.
4. WHEN the game ends, THE Game_Engine SHALL set the Best_Score to the greater of the current Best_Score and the final Score and persist the Best_Score to localStorage under key `flappy_best`.
5. WHEN the Game_Engine initializes, THE Game_Engine SHALL load the Best_Score from localStorage, defaulting to 0 when no stored value exists.

### Requirement 6: Difficulty Progression

**User Story:** As a player, I want the game to get harder as I score more, so that skilled play remains challenging.

#### Acceptance Criteria

1. THE Game_Engine SHALL compute the Level as the floor of the Score divided by 5 (POINTS_PER_LEVEL), plus 1.
2. THE Game_Engine SHALL compute the Pipe_Speed as the base speed of 2.2 plus the Level minus 1 multiplied by a speed step of 0.35, capped at a maximum speed of 6.0.
3. WHEN the computed Level exceeds the current Level, THE Game_Engine SHALL update the Level badge text, apply a bump animation to the Level badge for 220 milliseconds, and play the level-up sound effect.
4. WHILE the Game_State is PLAY, THE Game_Engine SHALL display the current Level badge in the HUD.
5. WHILE the Game_State is READY or OVER, THE Game_Engine SHALL hide the Level badge.

### Requirement 7: Game States

**User Story:** As a player, I want clear start, play, and game-over screens, so that I always know the current state of the game.

#### Acceptance Criteria

1. WHEN the Game_Engine initializes, THE Game_Engine SHALL set the Game_State to READY and display the start panel.
2. WHILE the Game_State is READY, THE Game_Engine SHALL animate the Bird with a vertical bobbing motion.
3. WHEN a new game starts, THE Game_Engine SHALL set the Game_State to PLAY and hide the start panel and the game-over panel.
4. WHEN the game ends, THE Game_Engine SHALL set the Game_State to OVER, display the final Score, display the Best_Score, and display the Medal tier for the final Score.
5. WHEN the game ends, THE Game_Engine SHALL display the game-over panel after a delay of 650 milliseconds.
6. THE Game_Engine SHALL award the Medal tier as follows: "PLATINUM LEGEND" for a Score of 40 or more, "GOLD" for 25 to 39, "SILVER" for 15 to 24, "BRONZE" for 5 to 14, and an encouragement message for a Score below 5.

### Requirement 8: Restart

**User Story:** As a player, I want to quickly restart after a game over, so that I can play again without friction.

#### Acceptance Criteria

1. WHEN the PLAY button is activated, THE Game_Engine SHALL start a new game.
2. WHEN the RETRY button is activated, THE Game_Engine SHALL start a new game.
3. WHEN a new game starts, THE Game_Engine SHALL reset the Bird position, vertical velocity, rotation, Pipes, particles, Score, frame counter, scroll offset, Pipe_Speed, and Level to their initial values.
4. WHEN a new game starts, THE Game_Engine SHALL set the Bird's initial vertical velocity to an upward lift so the Bird rises before falling.

### Requirement 9: Audio

**User Story:** As a player, I want sound effects with the option to mute, so that I get audio feedback on my terms.

#### Acceptance Criteria

1. THE Audio_Engine SHALL generate all sound effects procedurally using the Web Audio API without loading any audio asset files.
2. WHEN a Flap occurs, THE Audio_Engine SHALL play the flap sound effect.
3. WHEN the Score increments, THE Audio_Engine SHALL play the score sound effect.
4. WHEN the game ends, THE Audio_Engine SHALL play the hit sound effect followed by the die sound effect.
5. WHEN the Level increases, THE Audio_Engine SHALL play the level-up sound effect.
6. WHEN a new game starts from a user input gesture, THE Audio_Engine SHALL initialize the audio context.
7. WHEN the Mute_Toggle is activated, THE Audio_Engine SHALL toggle the muted state and update the Mute_Toggle icon to reflect the current state.
8. WHILE the muted state is active, THE Audio_Engine SHALL suppress all sound effects.

### Requirement 10: Visuals and Rich UI

**User Story:** As a player, I want a vibrant animated world, so that the game is visually engaging.

#### Acceptance Criteria

1. THE Game_Engine SHALL render the Bird with a layered animated wing, a tail that wags opposite the wing, an eye, and a beak.
2. THE Game_Engine SHALL render a multi-layer parallax background composed of mountains, hills, and bushes that scroll at fractions of the Pipe_Speed.
3. THE Game_Engine SHALL render a day-night sky cycle that transitions sky color and displays a sun, a moon, twinkling stars, and drifting clouds based on the day phase.
4. THE Game_Engine SHALL render each Pipe with a horizontal gradient fill and an end cap to convey a three-dimensional appearance.
5. THE Game_Engine SHALL render a textured Ground that scrolls horizontally during PLAY.
6. WHEN a Flap occurs, THE Game_Engine SHALL emit puff particles behind the Bird.
7. WHEN the game ends, THE Game_Engine SHALL emit an explosion of particles at the Bird position, apply a screen shake, and apply a white flash.
8. WHEN the browser window is resized, THE Game_Engine SHALL scale the canvas to fit within the viewport while preserving the aspect ratio, capped at a scale factor of 1.15.

### Requirement 11: Frame-Rate Independence

**User Story:** As a player, I want consistent physics regardless of my monitor's refresh rate, so that the game plays the same on any display.

#### Acceptance Criteria

1. THE Game_Loop SHALL advance game physics in fixed timesteps of 1000/60 milliseconds using a time accumulator.
2. WHEN the elapsed time between frames exceeds 250 milliseconds, THE Game_Loop SHALL clamp the elapsed time to 250 milliseconds.
3. THE Game_Loop SHALL limit catch-up physics updates to a maximum of 5 steps per rendered frame.
4. THE Game_Loop SHALL render exactly one frame per animation frame callback after applying pending physics updates.

### Requirement 12: Deployment

**User Story:** As a user, I want to run the game as a self-contained application that opens automatically, so that I can play without manual setup.

#### Acceptance Criteria

1. WHEN the Static_Server starts, THE Static_Server SHALL listen for HTTP requests on port 8000.
2. WHEN an HTTP request for the root path is received, THE Static_Server SHALL serve the index.html file.
3. WHEN an HTTP request for a known game file is received, THE Static_Server SHALL respond with the file content and a Content-Type header matching the file extension.
4. WHEN serving any file, THE Static_Server SHALL include no-cache response headers.
5. WHEN resolving a requested file, THE Static_Server SHALL first attempt to load the file from embedded classpath resources under `/web` and then fall back to the local filesystem.
6. IF a requested file is not found in embedded resources or the filesystem, THEN THE Static_Server SHALL respond with HTTP status 404.
7. WHEN resolving a filesystem fallback path, THE Static_Server SHALL reject paths that resolve outside the server root directory.
8. WHEN the Static_Server starts, THE Static_Server SHALL open the default browser to the game URL.
9. WHEN the Build_Script runs successfully, THE Build_Script SHALL produce a self-contained SkyHopper.exe application image using jpackage that bundles the Static_Server and the game files.
