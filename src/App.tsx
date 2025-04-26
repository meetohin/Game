import { useRef, useEffect, useState } from 'react';
import Webcam from 'react-webcam';
import { Holistic } from '@mediapipe/holistic';
import { drawLandmarks, NormalizedLandmarkList, NormalizedLandmark } from '@mediapipe/drawing_utils';
import { Camera } from '@mediapipe/camera_utils';

// Убираем фиксированные размеры, будем использовать размеры окна
const HAND_POINTS = {
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12
};

class Ball {
  hits: number = 0;
  misses: number = 0;
  color: string = "#FF00FF";
  x: number = 0.5;
  y: number = 0;
  speed_x = 0;
  speed_y = 0.02;
  r: number = 15;
  is_touched: boolean = false;
  crit_dist: number = 0.08;
  r_crit: number = 45;
  animation_speed = 6;

  respawn = (increaseSpeed: boolean = true) => {
    this.y = 0;
    this.x = Math.random();
    this.r = 15;
    this.is_touched = false;
    if (increaseSpeed) {
      this.speed_y *= 1.05;
    }
  }

  move = () => {
    this.x += this.speed_x;
    this.y += this.speed_y;
  }

  check = () => {
    if (this.r >= this.r_crit || this.y >= 0.98) {
      if (this.is_touched) {
        this.hits += 1;
      } else {
        this.misses += 1;
      }
      this.respawn();
    }
  }

  landmark = () => {
    let a: NormalizedLandmark = this;
    return a;
  }
}

let ball = new Ball();
ball.respawn(false);

const PoseDetection = () => {
  const webcamRef = useRef<Webcam>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hits, setHits] = useState(0);
  const [misses, setMisses] = useState(0);
  const [gameStarted, setGameStarted] = useState(false);
  const [gameOver, setGameOver] = useState(false);
  const holisticRef = useRef<Holistic | null>(null);
  const cameraRef = useRef<Camera | null>(null);
  const [windowSize, setWindowSize] = useState({
    width: window.innerWidth,
    height: window.innerHeight
  });

  useEffect(() => {
    const handleResize = () => {
      setWindowSize({
        width: window.innerWidth,
        height: window.innerHeight
      });
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const startGame = () => {
    ball.hits = 0;
    ball.misses = 0;
    ball.speed_y = 0.02;
    ball.respawn(false);
    setHits(0);
    setMisses(0);
    setGameStarted(true);
    setGameOver(false);
  };

  const drawHandPoints = (ctx: CanvasRenderingContext2D, landmarks: NormalizedLandmarkList) => {
    if (!landmarks) return;

    const pointsToDraw = [
      landmarks[HAND_POINTS.LEFT_WRIST],
      landmarks[HAND_POINTS.RIGHT_WRIST],
      landmarks[HAND_POINTS.LEFT_ELBOW],
      landmarks[HAND_POINTS.RIGHT_ELBOW]
    ];

    drawLandmarks(ctx, pointsToDraw, {
      color: '#FF5500',
      lineWidth: 1,
      radius: 6
    });
  };

  useEffect(() => {
    if (!gameStarted) return;

    const onResults = (results: any) => {
      if (gameOver) return;

      const canvas = canvasRef.current;
      if (!canvas) return;

      const canvasCtx = canvas.getContext('2d');
      if (!canvasCtx) return;

      canvasCtx.clearRect(0, 0, canvas.width, canvas.height);
      canvasCtx.save();
      canvasCtx.scale(-1, 1);
      canvasCtx.translate(-canvas.width, 0);

      if (results.image) {
        canvasCtx.drawImage(results.image, 0, 0, canvas.width, canvas.height);
      }

      let peopleLandmarks: NormalizedLandmarkList = results.poseLandmarks;
      
      if (peopleLandmarks) {
        ball.move();
        let rdist = Math.sqrt(
          Math.pow(peopleLandmarks[HAND_POINTS.RIGHT_WRIST].x - ball.x, 2) + 
          Math.pow(peopleLandmarks[HAND_POINTS.RIGHT_WRIST].y - ball.y, 2)
        );
        let ldist = Math.sqrt(
          Math.pow(peopleLandmarks[HAND_POINTS.LEFT_WRIST].x - ball.x, 2) + 
          Math.pow(peopleLandmarks[HAND_POINTS.LEFT_WRIST].y - ball.y, 2)
        );
        let dist = Math.min(rdist, ldist);

        if (dist <= ball.crit_dist) {
          ball.is_touched = true;
        }

        if (ball.is_touched) {
          ball.r += ball.animation_speed;
        } 

        ball.check();
        setHits(ball.hits);
        setMisses(ball.misses);

        if (ball.misses >= 5) {
          setGameOver(true);
        }

        drawLandmarks(canvasCtx, [ball.landmark()], {
          color: ball.color,
          lineWidth: 1,
          radius: ball.r
        });

        drawHandPoints(canvasCtx, peopleLandmarks);
      }
      
      canvasCtx.restore();
    };

    if (!holisticRef.current) {
      holisticRef.current = new Holistic({
        locateFile: (file) => {
          return `https://cdn.jsdelivr.net/npm/@mediapipe/holistic/${file}`;
        }
      });

      holisticRef.current.setOptions({
        modelComplexity: 1,
        smoothLandmarks: true,
        minDetectionConfidence: 0.5,
        minTrackingConfidence: 0.5
      });

      holisticRef.current.onResults(onResults);
    }

    if (!cameraRef.current && webcamRef.current?.video) {
      cameraRef.current = new Camera(webcamRef.current.video, {
        onFrame: async () => {
          if (webcamRef.current?.video) {
            await holisticRef.current?.send({ image: webcamRef.current.video });
          }
        },
        width: windowSize.width,
        height: windowSize.height
      });
      cameraRef.current.start();
    }

    return () => {
      if (cameraRef.current) {
        cameraRef.current.stop();
        cameraRef.current = null;
      }
      if (holisticRef.current) {
        holisticRef.current.close();
        holisticRef.current = null;
      }
    };
  }, [gameStarted, gameOver, windowSize]);

  return (
    <div style={{
      position: 'relative',
      width: '100vw',
      height: '100vh',
      overflow: 'hidden'
    }}>
      {/* Счёт поверх изображения */}
      <div style={{
        position: 'absolute',
        top: 20,
        left: 20,
        zIndex: 100,
        color: 'white',
        fontSize: '2rem',
        textShadow: '2px 2px 4px rgba(0, 0, 0, 0.8)',
        backgroundColor: 'rgba(0, 0, 0, 0.5)',
        padding: '10px 20px',
        borderRadius: '10px'
      }}>
        Попадания: {hits}  Промахи: {misses}
      </div>

      {!gameStarted ? (
        <div style={{
          position: 'absolute',
          top: '50%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
          zIndex: 100,
          textAlign: 'center'
        }}>
          <button onClick={startGame} style={{
            padding: '15px 30px',
            fontSize: '1.5rem',
            backgroundColor: '#4CAF50',
            color: 'white',
            border: 'none',
            borderRadius: '10px',
            cursor: 'pointer',
            boxShadow: '0 4px 8px rgba(0, 0, 0, 0.3)'
          }}>
            Начать игру
          </button>
        </div>
      ) : gameOver ? (
        <div style={{
          position: 'absolute',
          top: '50%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
          zIndex: 100,
          textAlign: 'center',
          color: 'white',
          backgroundColor: 'rgba(0, 0, 0, 0.7)',
          padding: '20px',
          borderRadius: '15px'
        }}>
          <h2 style={{ fontSize: '2rem', marginBottom: '20px' }}>Игра окончена! Ваш счет: {hits}</h2>
          <button onClick={startGame} style={{
            padding: '15px 30px',
            fontSize: '1.5rem',
            backgroundColor: '#4CAF50',
            color: 'white',
            border: 'none',
            borderRadius: '10px',
            cursor: 'pointer',
            boxShadow: '0 4px 8px rgba(0, 0, 0, 0.3)'
          }}>
            Играть снова
          </button>
        </div>
      ) : null}
      
      <div style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: '100%',
        height: '100%'
      }}>
        <Webcam
          audio={false}
          ref={webcamRef}
          style={{ display: 'none' }}
          width={windowSize.width}
          height={windowSize.height}
        />
        <canvas
          ref={canvasRef}
          width={windowSize.width}
          height={windowSize.height}
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover'
          }}
        />
      </div>
    </div>
  );
};

export default PoseDetection;