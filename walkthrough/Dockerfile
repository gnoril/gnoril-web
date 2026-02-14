FROM python:3.9-alpine

RUN pip install mkdocs-material

WORKDIR /docs

EXPOSE 8000

ENTRYPOINT ["mkdocs"]
CMD ["serve", "--dev-addr=0.0.0.0:${PORT:-8000}"]
