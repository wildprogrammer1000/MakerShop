FROM eclipse-temurin:21-jdk AS build
WORKDIR /app
COPY . .
RUN ./gradlew --no-daemon bootJar
FROM eclipse-temurin:21-jre-alpine
WORKDIR /app
COPY --from=build /app/build/libs/*.jar app.jar
USER 10001
ENTRYPOINT ["java","-Xms32m","-Xmx112m","-XX:+UseSerialGC","-XX:ActiveProcessorCount=1","-jar","app.jar"]
