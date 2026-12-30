FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /project
COPY service/pom.xml service/
COPY core/src/main/java core/src/main/java
COPY web/public/datasets web/public/datasets
COPY service/src service/src
RUN mvn -B -ntp -f service/pom.xml package
FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /project/service/target/campusflow-api-*.jar app.jar
USER 10001
EXPOSE 8080
ENTRYPOINT ["java","-jar","app.jar"]
