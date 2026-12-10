# This file is the main docker file configurations

# Official Node JS runtime as a parent image
FROM node:24-alpine

# Set the working directory to ./app
WORKDIR /app

# Install app dependencies
# Use both manifests so installation matches CI and the lockfile.
COPY package.json package-lock.json ./

RUN apk add --no-cache git

# Install any needed packages
RUN npm ci

# Bundle app source
COPY . /app

# Make port 3000 available to the world outside this container
EXPOSE 3000

# Run app.js when the container launches
CMD ["npm", "start", "--", "--host", "0.0.0.0"]
