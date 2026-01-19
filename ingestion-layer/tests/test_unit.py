import unittest
from unittest.mock import patch, MagicMock
import sys
import os

# Add parent dir to path
sys.path.append(os.path.join(os.path.dirname(__file__), '..'))

from src.main import app
from src.processor import count_tokens

class TestIngestionAPI(unittest.TestCase):
    def setUp(self):
        self.app = app.test_client()
        self.app.testing = True

    def test_health_check(self):
        response = self.app.get('/health')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json, {"status": "ok"})

    @patch('src.main.process_job')
    def test_process_endpoint_valid(self, mock_process):
        # Test valid request
        response = self.app.post('/process', json={"job_id": "123"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json, {"status": "processing_started", "job_id": "123"})
        mock_process.assert_called_once_with("123")

    def test_process_endpoint_invalid(self):
        # Test missing job_id
        response = self.app.post('/process', json={})
        self.assertEqual(response.status_code, 400)

class TestTokenizer(unittest.TestCase):
    @patch('src.processor.genai.Client')
    def test_count_tokens_success(self, mock_client_cls):
        # Setup Mock
        mock_client = MagicMock()
        mock_result = MagicMock()
        mock_result.total_tokens = 100
        mock_client.models.count_tokens.return_value = mock_result
        mock_client_cls.return_value = mock_client
        
        # Run
        tokens = count_tokens("some text")
        
        # Assert
        self.assertEqual(tokens, 100)
        
    @patch('src.processor.genai.Client')
    def test_count_tokens_fallback(self, mock_client_cls):
        # Setup Mock to raise exception
        mock_client_cls.side_effect = Exception("API Error")
        
        # Run with fallback logic (len // 4)
        text = "12345678"
        tokens = count_tokens(text)
        
        # Assert
        self.assertEqual(tokens, 2) # 8 chars // 4 = 2

if __name__ == '__main__':
    unittest.main()
