// pm2 process file. Run with: pm2 start ecosystem.config.js
module.exports = {
  apps: [
    {
      name: 'career-insights-explorer',
      script: 'server.js',
      env: {
        PORT: 3001,
        NODE_ENV: 'production'
      }
    }
  ]
};
