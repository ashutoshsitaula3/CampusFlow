FROM eclipse-temurin:21-jdk
WORKDIR /app
COPY backend/ backend/
COPY docs/ docs/
ENV CAMPUSFLOW_BIND=0.0.0.0
EXPOSE 8080
CMD ["java", "backend/CampusFlowServer.java", "8080"]
